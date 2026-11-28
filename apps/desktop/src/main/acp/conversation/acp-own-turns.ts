import type { AcpFollower, AcpOwnEvent } from '../acp-follow'
import type { AcpBackgroundReport } from '../feed/acp-feed-options'
import { noteBackground } from '../../agents/feed/background-work'
import { acpOf } from './acp-conversation'
import type { AcpSession } from './acp-session'

/**
 * Сколько ждать своего хода агента после конца фоновой задачи: Kimi пишет отчёт об исходе в тот
 * же миг, что и конец задачи. Хода нет и через паузу - задачу остановили, работа встала.
 */
const BACKGROUND_WAKE_GRACE_MS = 2000

/**
 * Сколько ждать хода с сообщением человека, которое Kimi держал в очереди, после конца своего хода:
 * Kimi начинает его в тот же миг. Хода нет - сообщение ушло внутрь прошлого хода или пропало, и
 * вкладка не должна висеть «в работе».
 */
const QUEUED_PERSON_GRACE_MS = 5000

/**
 * Свои ходы агента мимо ACP (ADR 0137) - в разговор вкладки. Ход агента, начатый на свободной
 * вкладке, - её ход: «работает», лента, конец со звуком и очередью. Начатый посреди хода вкладки
 * (подъём сессии, ход клиента) - только лента: вкладку закроет её ход. Сообщение человека, которое
 * агент поставил в свою очередь (был занят своим ходом), держит ход вкладки до хода, который на
 * него отвечает. Stop своего хода агент по ACP не принимает - его снимает перезапуск процесса.
 */
export class AcpOwnTurns {
  /** Идущий свой ход агента: его ли это ход вкладки и отвечает ли он на сообщение человека. */
  private turn: { owns: boolean; answers: boolean } | null = null
  /** Сообщение человека ждёт в очереди агента: ход вкладки - до ответа на него. */
  private waitingPerson = false
  private graceTimer: NodeJS.Timeout | null = null

  constructor(
    private readonly session: AcpSession,
    readonly follower: AcpFollower,
  ) {}

  /** Агент занят своим ходом или ждущим сообщением: Stop - перезапуск, `session/cancel` не дойдёт. */
  get busy(): boolean {
    return this.turn !== null || this.waitingPerson
  }

  /** Ход клиента не начался: агент занят своим, и сообщение встало к нему в очередь. */
  queuedPerson(): void {
    this.waitingPerson = true
  }

  handle(event: AcpOwnEvent): void {
    const { runtime } = this.session

    // Сессию сменили - её журнал больше не про эту вкладку; во время подъёма она ещё не своя.
    if (runtime.session !== this.session && runtime.session !== null) return

    const { feed } = acpOf(runtime)

    switch (event.kind) {
      case 'turnStarted':
        return this.started(event.report, event.person)
      case 'update':
        feed.builder.update(event.update)
        feed.schedule()
        return
      case 'steered':
        if (event.person && this.waitingPerson && this.turn)
          this.turn = { owns: true, answers: true }
        return
      case 'turnEnded':
        return this.ended(event.stopReason, event.error)
      case 'background':
        feed.builder.noteBackgroundTasks(event.tasks.length)
        noteBackground(runtime, feed.builder, BACKGROUND_WAKE_GRACE_MS)
        return
    }
  }

  /** Сессия кончилась: слежение снято, фоновые задачи погибли с процессом агента. */
  dispose(): void {
    this.follower.stop()
    this.clearGrace()
    this.turn = null
    this.waitingPerson = false
    acpOf(this.session.runtime).feed.builder.noteBackgroundTasks(0)
  }

  private started(report: AcpBackgroundReport | null, person: boolean): void {
    const { runtime } = this.session
    const { feed } = acpOf(runtime)
    const owns = !runtime.turnActive || this.waitingPerson

    this.clearGrace()
    this.turn = { owns, answers: person && this.waitingPerson }

    if (!runtime.turnActive) {
      runtime.turnActive = true
      runtime.update({ turnStartedAt: Date.now(), stopRequestedAt: null })
    }

    feed.builder.ownTurn(report)
    feed.schedule()
    runtime.syncStatus()
  }

  private ended(stopReason: string, error: string): void {
    const { turn } = this
    const { feed } = acpOf(this.session.runtime)

    this.turn = null

    const worked = feed.builder.ownTurnCompleted({ stopReason, error })

    feed.schedule()

    // Ход, который ответил на ждавшее сообщение, или ход вкладки без ждущих - конец хода вкладки.
    if (turn?.answers || (turn?.owns && !this.waitingPerson)) {
      this.waitingPerson = false

      return this.session.settle(stopReason, error || null, worked)
    }

    if (!this.waitingPerson) return

    // Ход агента кончился, а сообщение человека ещё ждёт у него в очереди: его ход вот-вот начнётся.
    this.graceTimer = setTimeout(() => {
      this.graceTimer = null

      if (!this.waitingPerson || this.turn) return

      this.waitingPerson = false
      this.session.settle('end_turn', null, false)
    }, QUEUED_PERSON_GRACE_MS)
    this.graceTimer.unref()
  }

  private clearGrace(): void {
    if (this.graceTimer) clearTimeout(this.graceTimer)

    this.graceTimer = null
  }
}
