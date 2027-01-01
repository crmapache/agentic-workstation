import { crossesShare, sharedKeyIdOf } from '@shared/shared-account'

import { HarnessRefusal } from '../../project-harness/harness-refusal'
import type { AgentSession } from './agent-parts'
import type { ConversationRuntime } from './conversation-runtime'
import type { SessionRecycle } from './session-recycle'

/** Сессия поднялась - разговор берёт её себе вместе с аккаунтом, на котором она поднята. */
export type AdoptSession = (session: AgentSession, accountId: string) => void

/**
 * Подъём сессии разговора: лента прочитана, гасимая сессия дожила, перезапуск, который ждал,
 * применён - и только тогда новая сессия, одна на разговор, сколько бы её ни просили разом.
 * Сессию разговор отдаёт сюда закрытой функцией: снаружи её не подменить.
 */
export class SessionOpening {
  private opening: Promise<AgentSession | null> | null = null
  /** Аккаунт последней сессии; её ещё не было - null, и сравнивать не с чем. */
  private account: string | null = null

  constructor(
    private readonly runtime: ConversationRuntime,
    private readonly recycle: SessionRecycle,
    private readonly adopt: AdoptSession,
  ) {}

  /**
   * Последняя сессия шла на своём аккаунте, а выбран чужой по ключу (ADR 0309), или наоборот. Дальше
   * разговор ведёт только человек: ни очередь, ни продолжение прерванного сами туда не уходят.
   */
  get isAway(): boolean {
    const { runtime, account } = this

    return account !== null && crossesShare(account, runtime.host.accountId(runtime))
  }

  /**
   * Лента прочитана, сессия поднята - или null и причина во вкладке.
   * Гасимая сессия сначала доживает: её выход ещё должен снять ход и вопросы. Живая,
   * но ждущая перезапуска, - сменяется, если разговор свободен.
   */
  async prepare(): Promise<AgentSession | null> {
    const { runtime } = this

    await runtime.loadFeed()
    await runtime.settleStopping()
    this.recycle.clearIdleTimer()
    runtime.applyPendingRestart()

    if (runtime.session?.isAlive) return runtime.session

    // На чужом аккаунте или на пути с него: журнал прежней сессии ещё едет, а новая начнёт с него.
    // Без личного слоя (ADR 0319) журнал перед запуском чистится: прежний процесс должен дописать.
    const isIsolated = runtime.host.harness.isIsolated(runtime.meta.projectPath)

    if (this.isAway || isIsolated || sharedKeyIdOf(runtime.accountId) !== null) {
      await this.recycle.settled()
    }

    this.opening ??= this.open().finally(() => {
      this.opening = null
    })

    return this.opening
  }

  private async open(): Promise<AgentSession | null> {
    const { runtime } = this
    const accountId = runtime.host.accountId(runtime)
    // Сбой подготовки (файловая система, CLI) - причина во вкладке, а не повисший ход.
    const session = await this.launch(accountId).catch((error: unknown) => {
      console.warn('[agents] сессия разговора не поднялась', error)
      runtime.update(
        error instanceof HarnessRefusal
          ? { error: 'harness-refused', refusal: { code: error.code, detail: error.detail } }
          : { error: 'start-failed' },
      )

      return null
    })

    if (!session || runtime.isDisposed) {
      if (session) void session.stop()

      return null
    }

    // Пока сессия поднималась, человек выбрал другой аккаунт: на прежний его слова не уйдут.
    if (accountId !== runtime.host.accountId(runtime)) {
      await session.stop()

      return this.open()
    }

    this.account = accountId
    this.adopt(session, accountId)

    return session
  }

  /** Сначала - можно ли здесь работать вообще, потом подъём: харнес проекта важнее сообщения. */
  private async launch(accountId: string): Promise<AgentSession | null> {
    const { runtime } = this
    const { projectPath } = runtime.meta
    const { harness } = runtime.host

    harness.admit(projectPath, accountId)

    const isIsolated = harness.isIsolated(projectPath)
    // Спрашивается до подъёма: он и сам может оставить в ленте строку.
    const hasPast = runtime.feed.builder.items.length > 0
    const session = await runtime.host.driver.open(runtime)

    if (session) this.noteHarness(isIsolated, hasPast)

    return session
  }

  /** Разговор уже шёл с другим харнесом - лента говорит о смене; новому говорить не о чем. */
  private noteHarness(isIsolated: boolean, hasPast: boolean) {
    const { runtime } = this
    const { meta, feed } = runtime
    const wasIsolated = meta.harnessOnly === true

    if (wasIsolated === isIsolated) return

    runtime.update({ harnessOnly: isIsolated })

    if (!hasPast) return

    feed.builder.addNotice('harness-changed', isIsolated ? 'project' : 'full')
    feed.flush()
  }
}
