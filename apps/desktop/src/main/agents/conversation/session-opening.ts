import { crossesShare, sharedKeyIdOf } from '@shared/shared-account'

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
    if (this.isAway || sharedKeyIdOf(runtime.accountId) !== null) await this.recycle.settled()

    this.opening ??= this.open().finally(() => {
      this.opening = null
    })

    return this.opening
  }

  private async open(): Promise<AgentSession | null> {
    const { runtime } = this
    const accountId = runtime.host.accountId(runtime)
    // Сбой подготовки (файловая система, CLI) - причина во вкладке, а не повисший ход.
    const session = await runtime.host.driver.open(runtime).catch((error: unknown) => {
      console.warn('[agents] сессия разговора не поднялась', error)
      runtime.update({ error: 'start-failed' })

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
}
