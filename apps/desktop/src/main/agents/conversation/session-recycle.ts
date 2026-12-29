import type { ClosedReason } from '@shared/conversation-feed'

import { awaitsBackground } from '../feed/background-work'
import type { AgentSession } from './agent-parts'
import type { ConversationRuntime } from './conversation-runtime'
import { IDLE_SLEEP_MS } from './conversation.constants'

/**
 * Когда гасить сессию разговора, не закрывая его: перезапуск (конфиг MCP, аккаунт или
 * окно контекста поменялись, а CLI читает их только на старте) и сон после простоя. Оба ждут свободы:
 * ход, вопросы (и вопрос сбоку), откат, фоновые агенты, команды и будильник агента не рвутся.
 * Новая сессия поднимется на следующее сообщение, продолжив разговор.
 */
export class SessionRecycle {
  /** Конфиг MCP или аккаунт поменялся: сессия перезапустится, как только освободится. */
  private restartPending = false
  /** Служебные вопросы живой сессии в пути (/btw): ход они не начинают, но ответа ждут от неё. */
  private errands = 0
  private idleTimer: NodeJS.Timeout | null = null
  private retired: Promise<unknown> = Promise.resolve()

  /** letGo - снять сессию с разговора: она гаснет, а он остаётся (закрытая функция разговора). */
  constructor(
    private readonly runtime: ConversationRuntime,
    private readonly letGo: () => AgentSession | null,
  ) {}

  restart(): void {
    this.restartPending = true
    this.applyPending()
  }

  /**
   * Перезапуск, который ждал свободы. Зовут везде, где разговор освобождается, и перед
   * новым ходом: иначе ход ушёл бы в старую сессию - на прежнем аккаунте. Фоновая команда и
   * будильник - тоже работа: агент кончил ход и ждёт отчёта или пробуждения, а перезапуск убил
   * бы их вместе с процессом CLI, и разговор ждал бы того, что уже не придёт. Не ждёт фона
   * только переезд на другой аккаунт - он гасит сессию сам (stopNow) и велит агенту продолжить.
   */
  applyPending(): void {
    const { runtime } = this
    const isBusy = !runtime.isFree || runtime.rewinding || this.errands > 0 || this.hasBackground

    if (!this.restartPending || isBusy) return

    this.restartPending = false

    const session = this.letGo()

    // Выход заменённой сессии сюда уже не дойдёт (она больше не наша): фон закрывается
    // здесь, иначе учёт команд держал бы следующую сессию без сна навсегда.
    if (session) {
      runtime.feed.builder.abortBackground('restarted')
      runtime.feed.flush()
    }

    if (session) this.retire(session)
  }

  /** Снятые с разговора сессии закрылись: чужая дописывает журнал, который прочтёт следующая. */
  settled(): Promise<unknown> {
    return this.retired
  }

  /**
   * Сессии задан вопрос мимо хода: до ответа она не перезапускается, иначе вопрос умер бы с ней.
   * Ответ пришёл или не придёт - вернувшуюся функцию зовут один раз, и отложенный перезапуск идёт.
   */
  holdForErrand(): () => void {
    this.errands += 1

    return () => {
      this.errands -= 1
      this.applyPending()
    }
  }

  /**
   * Погасить сессию сейчас, не дожидаясь фона (переезд на другой аккаунт): фоновые агенты и
   * команды гибнут с процессом, и лента называет причину reason, а не голый выход. Вопросы
   * и ход снимает выход сессии, как всегда. Сбывается, когда процесс закрылся.
   */
  stopNow(reason: ClosedReason): Promise<void> {
    const { session, feed } = this.runtime

    if (!session) return Promise.resolve()

    feed.builder.abortBackground(reason)
    feed.flush()

    return session.stop()
  }

  /**
   * Сон сессии после простоя. Фоновые агенты, флот workflow, фоновые команды, наблюдатели
   * Monitor и будильник - работа этой сессии: вкладка выглядит простаивающей, а сон убил бы их молча.
   */
  scheduleSleep(): void {
    this.clearIdleTimer()
    this.idleTimer = setTimeout(() => {
      const { runtime } = this
      // Очередь, которая ждёт человека, - не работа: сессия может уснуть.
      const hasOutgoing = runtime.meta.queue.length > 0 && !runtime.outbox.isHeld

      const isBusy = !runtime.isFree || hasOutgoing || this.errands > 0 || this.hasBackground

      if (isBusy) return this.scheduleSleep()

      const session = this.letGo()

      if (session) this.retire(session)
    }, IDLE_SLEEP_MS)
    this.idleTimer.unref()
  }

  clearIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)

    this.idleTimer = null
  }

  private retire(session: AgentSession) {
    this.retired = Promise.all([this.retired, session.stop().catch(() => undefined)])
  }

  /** Фон сессии: агенты, флоты workflow, команды, наблюдатели, будильник. Он умирает с процессом CLI. */
  private get hasBackground(): boolean {
    return awaitsBackground(this.runtime.feed.builder)
  }
}
