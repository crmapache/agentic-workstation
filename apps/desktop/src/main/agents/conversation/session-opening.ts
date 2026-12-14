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

  constructor(
    private readonly runtime: ConversationRuntime,
    private readonly recycle: SessionRecycle,
    private readonly adopt: AdoptSession,
  ) {}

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

    this.opening ??= this.open().finally(() => {
      this.opening = null
    })

    return this.opening
  }

  private async open(): Promise<AgentSession | null> {
    const { runtime } = this
    const accountId = runtime.host.accountId()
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

    this.adopt(session, accountId)

    return session
  }
}
