import type { JournalSpeaker } from '../run-stream/run-journal'
import type { AcpAgent } from '../../acp/acp-agent'
import type { AcpFollower, AcpOwnEvent, AcpBackgroundTask } from '../../acp/acp-follow'
import type { AcpBackgroundReport } from '../../acp/feed/acp-feed-options'
import type { AcpStopReason, AcpPromptResult, AcpSessionUpdate } from '../../acp/protocol/acp-types'
import { isSlashCommand } from '../../agents/conversation/conversation.utils'
import type { CliMessage } from '../../claude/cli/cli-messages'
import type { AcpTurnTranslator } from './acp-run-turns'

/**
 * Сколько ждать хода с сообщением прогона, которое Kimi держал в очереди, после конца своего хода:
 * Kimi начинает его в тот же миг. Хода нет - сообщение ушло внутрь прошлого хода или пропало, и
 * карточка не должна ждать его до потолка.
 */
const QUEUED_PROMPT_GRACE_MS = 5000

/** Что своим ходам агента нужно от процесса прогона. */
export type AcpRunOwnPort = {
  readonly turns: AcpTurnTranslator
  /** Обновление хода - как пришедшее по ACP: вызовы - в журнал, ответ - движку. */
  updated: (update: AcpSessionUpdate) => void
  note: (who: JournalSpeaker, text: string) => void
  /** Строка движку вне хода (фоновые задачи). */
  emit: (message: CliMessage) => void
  /** Ход кончился (итог движку, вопросы сняты), потом - следующее сообщение прогона. */
  finish: (result: AcpPromptResult) => void
  fail: (message: string) => void
}

/**
 * Фоновые задачи агента строкой движка, как `background_tasks_changed` у Claude: субагент -
 * помощник, которого ждут; команда и прочее - команда, конец которой будит агента (`wakes_agent`):
 * её движок ждёт не дольше потолка команды помощника (dev-сервер не держит карточку вечно).
 */
export const backgroundLine = (tasks: readonly AcpBackgroundTask[]): CliMessage => ({
  type: 'system',
  subtype: 'background_tasks_changed',
  tasks: tasks.map((task) => ({
    task_id: task.id,
    task_type: task.kind === 'agent' ? 'local_agent' : 'local_bash',
    wakes_agent: true,
  })),
})

/**
 * Свои ходы агента мимо ACP в прогоне (ADR 0137). Ход без сообщения прогона - для движка новый
 * ход, как ход, которым CLI Claude будит агента: начало, ответ, итог. Сообщение прогона, которое
 * агент поставил в свою очередь (был занят своим ходом), держит ход до хода, который на него
 * отвечает. Фоновые задачи - помощниками карточки: конец хода, пока они идут, - ещё не ответ.
 */
export class AcpRunOwnTurns {
  private turn: { answers: boolean } | null = null
  /** Сообщение прогона ждёт в очереди агента: ход движка - до ответа на него. */
  private waitingPrompt = false
  private grace: NodeJS.Timeout | null = null

  constructor(
    private readonly port: AcpRunOwnPort,
    readonly follower: AcpFollower,
  ) {}

  /** Агент занят своим ходом или держит сообщение прогона: Stop - перезапуск, `session/cancel` не дойдёт. */
  get busy(): boolean {
    return this.turn !== null || this.waitingPrompt
  }

  /**
   * Ответ на ход прогона пришёл (журнал дочитан). Агент ответил «готово» сразу, не начав ход: он
   * занят своим ходом, и сообщение встало к нему в очередь (Kimi 2.7). Тогда ход не кончается -
   * его закроет ход, который ответит на сообщение; ответ - true. Команда «/» хода не начинает и в
   * очередь не встаёт.
   */
  async prompted(text: string): Promise<boolean> {
    const queued = (await this.follower.prompted()) && !isSlashCommand(text)

    if (queued) this.waitingPrompt = true

    return queued
  }

  handle(event: AcpOwnEvent): void {
    switch (event.kind) {
      case 'turnStarted':
        return this.started(event.report, event.person)
      case 'update':
        this.port.updated(event.update)
        // Кусок ответа из журнала - целое сообщение: следующий не приклеится к нему.
        if (event.update.sessionUpdate === 'agent_message_chunk') this.port.turns.breakMessage()
        return
      case 'steered':
        if (event.person && this.waitingPrompt && this.turn) this.turn.answers = true
        return
      case 'turnEnded':
        return this.ended(event.stopReason, event.error)
      case 'background':
        return this.port.emit(backgroundLine(event.tasks))
    }
  }

  dispose(): void {
    this.follower.stop()
    this.clearGrace()
    this.turn = null
    this.waitingPrompt = false
  }

  private started(report: AcpBackgroundReport | null, person: boolean): void {
    this.clearGrace()
    this.turn = { answers: person && this.waitingPrompt }

    if (this.port.turns.isOpen) this.port.turns.breakMessage()
    else this.port.turns.started()
    if (report) this.port.note('background', `${report.status} ${report.what}`)
  }

  private ended(stopReason: AcpStopReason, error: string): void {
    const { turn } = this

    this.turn = null

    if (!turn) return
    if (this.waitingPrompt && !turn.answers) return this.awaitPrompt()

    this.waitingPrompt = false

    if (error) this.port.fail(error)
    else this.port.finish({ stopReason })
  }

  /** Свой ход агента кончился, а сообщение прогона ещё ждёт у него в очереди. */
  private awaitPrompt(): void {
    this.grace = setTimeout(() => {
      this.grace = null

      if (!this.waitingPrompt || this.turn) return

      this.waitingPrompt = false
      this.port.finish({ stopReason: 'end_turn' })
    }, QUEUED_PROMPT_GRACE_MS)
    this.grace.unref()
  }

  private clearGrace(): void {
    if (this.grace) clearTimeout(this.grace)

    this.grace = null
  }
}

/**
 * Слежение за своими ходами агента в прогоне, если драйвер его умеет (AcpAgent.follow). Журнал
 * новой сессии - с начала, продолженной - с конца; находится до первого хода прогона. alive - жив
 * ли ещё процесс прогона: события погасшего не нужны.
 */
export const followRunOwnTurns = async (
  agent: AcpAgent,
  session: { sessionId: string; fresh: boolean },
  port: AcpRunOwnPort,
  alive: () => boolean,
): Promise<AcpRunOwnTurns | null> => {
  if (!agent.follow) return null

  const own: { turns: AcpRunOwnTurns | null } = { turns: null }
  const follower = agent.follow(session.sessionId, session.fresh ? 'start' : 'end', (event) => {
    if (alive()) own.turns?.handle(event)
  })

  own.turns = new AcpRunOwnTurns(port, follower)
  await follower.ready

  return own.turns
}
