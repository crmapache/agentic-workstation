import type { AcpOwnEvent } from '../acp/acp-follow'
import type { AcpToolCall, AcpStopReason } from '../acp/protocol/acp-types'
import { updatesOf, approvalCallOf } from './kimi-journal-updates'
import { kimiPrompts } from './kimi-replay'

type Entry = Record<string, unknown>

const isRecord = (value: unknown): value is Entry =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Номер хода: в начале хода - числом, в событиях хода - строкой. */
const turnIdOf = (value: unknown): string =>
  typeof value === 'number' || typeof value === 'string' ? String(value) : ''

/**
 * Строка журнала начинается с вида записи: по нему лишнее отбрасывается без разбора JSON. Kimi
 * пишет слитно, пробелы допускаются - запись, сохранённая другим кодом, не должна пропасть молча.
 */
const KIND = /^\{\s*"type"\s*:\s*"([^"]+)"/

/** Записи, которые нужны ленте и вкладке; расход, снимки инструментов и прочее - нет. */
const WANTED = new Set([
  'turn.prompt',
  'turn.ended',
  'context.append_loop_event',
  'task.started',
  'task.terminated',
  'prompt.steered',
  'interaction.request',
  'interaction.resolved',
])

/** Сколько неотвеченных вопросов разрешения помнить: на вопрос отвечают, и он забывается. */
const MAX_APPROVALS = 32

/** Как кончился ход у Kimi - причина остановки ACP, как `turnEndReasonToStopReason` у Kimi. */
const stopReasonOf = (reason: string): AcpStopReason => {
  if (reason === 'cancelled') return 'cancelled'

  return reason === 'blocked' ? 'refusal' : 'end_turn'
}

/** Запись журнала; недописанная или битая строка - null. */
const parsed = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** id задачи из id отчёта о ней: `task:<задача>:<исход>`. */
const taskOfPrompt = (promptId: string): string => /^task:(.+):[^:]+$/.exec(promptId)?.[1] ?? ''

/**
 * Журнал сессии Kimi (`agents/main/wire.jsonl`, ADR 0137) построчно - в события своих ходов
 * Kimi. Ход клиента - тот, что начался, пока клиент ждёт ответа на `session/prompt`, со словами
 * человека: его ACP пришлёт сам, журнал его пропускает. Всё остальное - свой ход Kimi: отчёт
 * фоновой задачи, ход цели, сообщение, которое Kimi держал в очереди, пока был занят. Фоновые
 * задачи - по записям их начала и конца (и отчёту об исходе: потерянная записи конца не имеет).
 */
export class KimiJournal {
  /** Клиент ждёт ответа на свой ход. */
  private pending = false
  /** За время ожидания начался ход клиента. */
  private drivenSeen = false
  /** Идущий ход: id и свой ли он у Kimi. */
  private turn: { id: string; own: boolean } | null = null
  /** Идущие фоновые задачи: id → вид (`process` - команда, `agent` - субагент). */
  private readonly tasks = new Map<string, string>()
  /** События своих ходов, пришедшие за ход клиента: отдаются после его ответа. */
  private held: AcpOwnEvent[] = []
  /** Неотвеченные вопросы разрешения: id вопроса Kimi → вызов ACP, о котором спрашивают. */
  private readonly approvals = new Map<string, AcpToolCall>()

  constructor(private readonly emit: (event: AcpOwnEvent) => void) {}

  /** Идёт свой ход Kimi. */
  get ownTurn(): boolean {
    return this.turn?.own === true
  }

  prompting(): void {
    this.pending = true
    this.drivenSeen = false
  }

  /** Ответ на ход клиента пришёл (журнал уже дочитан): true - ход не начался, Kimi занят своим. */
  prompted(): boolean {
    const queued = this.pending && !this.drivenSeen && this.ownTurn

    this.pending = false
    this.drivenSeen = false

    return queued
  }

  /** Вызов, о котором Kimi спрашивает разрешения (id - как в вопросе ACP); null - не встречался. */
  approval(toolCallId: string): AcpToolCall | null {
    for (const call of this.approvals.values()) {
      if (call.toolCallId === toolCallId) return call
    }

    return null
  }

  release(): void {
    const held = this.held

    this.held = []
    for (const event of held) this.emit(event)
  }

  /** Строка журнала; битая или чужая (субагент) - пропускается. */
  line(raw: string): void {
    const kind = KIND.exec(raw)?.[1]

    if (!kind || !WANTED.has(kind)) return

    const entry = parsed(raw)

    if (!isRecord(entry) || text(entry['agentId']) !== 'main') return

    switch (kind) {
      case 'turn.prompt':
        return this.started(entry)
      case 'context.append_loop_event':
        return this.step(isRecord(entry['event']) ? entry['event'] : {})
      case 'turn.ended':
        return this.ended(entry)
      case 'prompt.steered':
        return this.steered(entry)
      case 'interaction.request':
        return this.asked(entry)
      case 'interaction.resolved':
        this.approvals.delete(text(entry['id']))
        return
      default:
        return this.task(kind, isRecord(entry['info']) ? entry['info'] : {})
    }
  }

  private out(event: AcpOwnEvent): void {
    if (this.pending) this.held.push(event)
    else this.emit(event)
  }

  private started(entry: Entry): void {
    const origin = isRecord(entry['origin']) ? entry['origin'] : {}
    const kind = text(origin['kind'])
    const person = entry['trigger'] === 'normal' && (kind === 'user' || kind === 'skill_activation')
    const driven = this.pending && person
    const input = Array.isArray(entry['input']) ? entry['input'].filter(isRecord) : []
    const words = text(input.find((block) => block['type'] === 'text')?.['text'])

    if (driven) this.drivenSeen = true
    // Отчёт об исходе задачи - её конец, даже если записи конца нет (потеряна с процессом).
    if (kind === 'task') this.taskEnded(text(origin['taskId']))

    this.turn = { id: turnIdOf(entry['turnId']), own: !driven }

    if (driven) return

    const prompt = person ? null : kimiPrompts(words)

    this.out({
      kind: 'turnStarted',
      report: prompt?.kind === 'agent' ? prompt.report : null,
      person,
    })
  }

  private step(event: Entry): void {
    const { turn } = this
    // У итога вызова номера хода нет: он всегда про идущий ход.
    const turnId = event['turnId'] === undefined ? turn?.id : turnIdOf(event['turnId'])

    if (!turn?.own || turnId !== turn.id) return

    for (const update of updatesOf(turn.id, event)) this.out({ kind: 'update', update })
  }

  private ended(entry: Entry): void {
    const { turn } = this

    if (!turn || turnIdOf(entry['turnId']) !== turn.id) return

    this.turn = null

    if (!turn.own) return

    const reason = text(entry['reason'])
    const error = isRecord(entry['error']) ? entry['error'] : {}

    this.out({
      kind: 'turnEnded',
      stopReason: stopReasonOf(reason),
      error:
        reason === 'failed'
          ? text(error['message']) || text(error['name']) || 'The turn failed.'
          : '',
    })
  }

  /** Kimi спросил разрешения: запомнить, о каком вызове, - вопрос ACP придёт без входа. */
  private asked(entry: Entry): void {
    const request = isRecord(entry['request']) ? entry['request'] : {}
    const call = entry['kind'] === 'approval' ? approvalCallOf(request) : null

    if (!call) return

    this.approvals.set(text(entry['id']), call)

    // Ответ, которого журнал не увидел (процесс упал), не держит память вечно.
    for (const id of this.approvals.keys()) {
      if (this.approvals.size <= MAX_APPROVALS) break

      this.approvals.delete(id)
    }
  }

  private steered(entry: Entry): void {
    const ids = Array.isArray(entry['promptIds']) ? entry['promptIds'].map(text) : []

    for (const id of ids) this.taskEnded(taskOfPrompt(id))
    if (this.ownTurn) {
      this.out({ kind: 'steered', person: ids.some((id) => !id.startsWith('task:')) })
    }
  }

  private task(kind: string, info: Entry): void {
    const id = text(info['taskId'])

    if (!id) return
    if (kind === 'task.terminated') return this.taskEnded(id)
    if (this.tasks.has(id)) return

    this.tasks.set(id, text(info['kind']))
    this.background()
  }

  private taskEnded(id: string): void {
    if (!this.tasks.delete(id)) return

    this.background()
  }

  private background(): void {
    this.out({
      kind: 'background',
      tasks: [...this.tasks].map(([id, kind]) => ({ id, kind })),
    })
  }
}
