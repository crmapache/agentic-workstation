import type { FeedItem, TaskEntry } from '@shared/conversation-feed'

import type { AcpToolCall, AcpPlanEntry, AcpSessionUpdate } from '../protocol/acp-types'
import { PlainFeedBuilder } from '../../agents/feed/plain-feed-builder'
import { compactItem } from './acp-compaction'
import { failureCodeOf } from './acp-failures'
import type { AcpFeedOptions, AcpBackgroundReport } from './acp-feed-options'
import { FEED_DEFAULTS } from './acp-feed-options'
import { acpToolItem, mergeToolCall } from './acp-tools'

/** Чем кончился ход ACP: причина остановки и ошибка запроса, если была. */
export type AcpTurnEnd = { stopReason: string; error: string }

/** Служебная вставка агента в «сообщении человека» при повторе истории. */
const SYSTEM_REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g

/** Элементы, которые значат, что ход идёт: отметки (отчёт фоновой задачи) ход не начинают. */
const TURN_WORK: ReadonlySet<FeedItem['kind']> = new Set(['user', 'assistant', 'thinking', 'tool'])

/**
 * Лента разговора ACP (ADR 0092): обновления сессии (`session/update`) - в общие элементы ленты.
 * У кусков ответа и размышления нет id сообщения: куски одного вида подряд - один элемент,
 * вызов или смена вида начинают новый. Вызов растёт от `tool_call` через обновления к итогу.
 * Повтор истории (`session/load`) идёт тем же путём: человек - `user_message_chunk`.
 */
export class AcpFeedBuilder extends PlainFeedBuilder {
  private readonly calls = new Map<string, AcpToolCall>()
  /** Растущий текст: ответ или размышление, куда идут следующие куски того же вида. */
  private open: { kind: 'assistant' | 'thinking' | 'user'; id: string } | null = null
  private taskEntries: TaskEntry[] = []
  private tasksChanged = false
  private backgroundTasks = 0

  private readonly own: Required<AcpFeedOptions>

  constructor(options: AcpFeedOptions = {}) {
    const own = { ...FEED_DEFAULTS, ...options }

    super(own.thumbnail, own.now, own.idPrefix)
    this.own = own
  }

  get tasks(): readonly TaskEntry[] {
    return this.taskEntries
  }

  /** Фоновые задачи агента, о которых ACP молчит (Kimi - из журнала): их конец будит агента. */
  override get hasBackgroundCommands(): boolean {
    return this.backgroundTasks > 0
  }

  /** Обновление сессии - в ленту; что не про ленту (модель, имя, окно), разбирает сессия. */
  update(update: AcpSessionUpdate): void {
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
        return this.appendText(
          'assistant',
          update.content.type === 'text' ? update.content.text : '',
        )
      case 'agent_thought_chunk':
        return this.appendText(
          'thinking',
          update.content.type === 'text' ? update.content.text : '',
        )
      case 'user_message_chunk':
        return this.replayedUser(update.content.type === 'text' ? update.content.text : '')
      case 'tool_call':
      case 'tool_call_update':
        return this.toolUpdate(update)
      case 'plan':
        return this.plan(update.entries)
      case 'compaction_update':
        return this.compaction(update.compactionId, update.status, update.error ?? '')
      default:
        return undefined
    }
  }

  /** Вызов не разрешён (ответ «нет» на вопрос разрешения): следом агент шлёт «failed». */
  toolDenied(toolCallId: string): void {
    this.store.update(this.own.toolId(toolCallId), 'tool', (tool) => ({
      ...tool,
      status: 'denied',
      endedAt: this.own.now(),
    }))
  }

  /**
   * Ход кончился: незаконченное закрыто, строка хода с файлами; ошибка - строкой. У хода из
   * повтора истории времени нет (ACP его не повторяет): строка хода - без него, а не с нулём.
   */
  turnCompleted(end: AcpTurnEnd, replayed = false): void {
    this.finishTurn({
      interrupted: end.stopReason === 'cancelled',
      isError: Boolean(end.error),
      notices: [
        ...(end.error ? [[failureCodeOf(end.error), end.error] as const] : []),
        ...(end.stopReason === 'refusal' ? [['cli-error', 'refusal'] as const] : []),
      ],
      replayed,
    })
  }

  /** Сколько фоновых задач агента идёт сейчас (ADR 0137). */
  noteBackgroundTasks(count: number): void {
    this.backgroundTasks = count
  }

  /** Свой ход агента вживую (ADR 0137): прошлый закрыт, часы работы идут, отчёт - отметкой. */
  ownTurn(report: AcpBackgroundReport | null): void {
    const at = this.own.now()

    this.agentTurn(report, false)
    this.work.begin(at)
    this.turnStartedAt = at
    this.stopReason = null
  }

  /**
   * Свой ход агента кончился. Без работы и без сбоя (Kimi только записал отчёт задачи) строки хода
   * нет; ответ - встала ли она.
   */
  ownTurnCompleted(end: AcpTurnEnd): boolean {
    if (!end.error && !this.turnWorked()) {
      this.closeText()

      return false
    }

    this.turnCompleted(end)

    return true
  }

  /** Повтор истории кончился: последний ход закрыт строкой хода, текст - законченным. */
  finishReplay(): void {
    this.closeReplayedTurn()
    this.closeText()
  }

  drain(): { upserts: FeedItem[]; removes: string[]; tasks?: TaskEntry[] | undefined } {
    const tasks = this.tasksChanged ? this.taskEntries : undefined

    this.tasksChanged = false

    return { upserts: this.store.drainTouched(), removes: this.store.drainRemoved(), tasks }
  }

  private appendText(kind: 'assistant' | 'thinking', delta: string): void {
    if (!delta) return

    if (this.open?.kind !== kind) {
      this.closeText()
      this.open = { kind, id: this.nextId(kind === 'assistant' ? 'text' : 'think') }
    }

    const { id } = this.open
    const known = this.store.get(id)
    const before =
      known && (known.kind === 'assistant' || known.kind === 'thinking') ? known.text : ''

    this.store.put(
      kind === 'assistant'
        ? { kind, id, parentToolUseId: null, text: before + delta, streaming: true }
        : { kind, id, parentToolUseId: null, text: before + delta, streaming: true, tokens: 0 },
    )
  }

  /**
   * Сообщение человека из повтора истории: куски подряд - одно сообщение, новое закрывает прошлый
   * ход строкой хода. Своё, что агент повторил так же, разбирает драйвер (prompts).
   */
  private replayedUser(chunk: string): void {
    // `<system-reminder>` - вставки агента (Kimi повторяет их кусками человека): вырезаются, кусок
    // только из них не начинает сообщения.
    const cleaned = chunk.replace(SYSTEM_REMINDER, '')
    const prompt = cleaned.trim() ? this.own.prompts(cleaned) : null

    if (prompt?.kind === 'agent') return this.agentTurn(prompt.report, true)
    if (prompt?.kind !== 'person') return

    if (this.open?.kind === 'user') {
      const known = this.store.get(this.open.id)

      if (known?.kind === 'user') this.store.put({ ...known, text: known.text + prompt.text })

      return
    }

    this.closeReplayedTurn()

    const id = this.nextId('user')
    const at = this.own.timeOf(chunk)

    this.addUserMessage(id, prompt.text, [], false)
    this.open = { kind: 'user', id }
    if (at !== null) this.store.update(id, 'user', (user) => ({ ...user, time: at }))
  }

  /**
   * Ход, который агент начал сам, без слов человека (Kimi: отчёт фоновой задачи, цель): прошлый
   * ход закрыт, отчёт - отметкой BACKGROUND, а не сообщением человека с тегами.
   */
  private agentTurn(report: AcpBackgroundReport | null, replayed: boolean): void {
    if (this.turnWorked()) this.turnCompleted({ stopReason: 'end_turn', error: '' }, replayed)
    this.closeText()
    this.turns.begin('', false)
    if (!report) return

    this.store.put({
      kind: 'notice',
      id: this.nextId('notice'),
      parentToolUseId: null,
      code: 'background-report',
      detail: report.what,
      subject: report.status,
      replayed,
    })
  }

  /** Ход открыт, пока после его строки хода есть работа: отметки его не открывают. */
  private turnWorked(): boolean {
    const items = this.store.items
    const since = items.findLastIndex((item) => item.kind === 'turn') + 1

    return items.slice(since).some((item) => TURN_WORK.has(item.kind))
  }

  /** Ход повтора, в котором была работа, - закрыт строкой хода без времени. */
  private closeReplayedTurn(): void {
    if (this.turnWorked()) this.turnCompleted({ stopReason: 'end_turn', error: '' }, true)
  }

  private toolUpdate(update: AcpToolCall): void {
    this.closeText()

    const id = this.own.toolId(update.toolCallId)
    const call = mergeToolCall(this.calls.get(id), update)
    const known = this.store.get(id)

    this.calls.set(id, call)
    this.store.put(
      acpToolItem(id, call, known?.kind === 'tool' ? known : null, this.own.lens, this.own.now()),
    )
  }

  private plan(entries: readonly AcpPlanEntry[]): void {
    this.taskEntries = entries.map((entry, index) => ({
      id: String(index + 1),
      subject: entry.content,
      activeForm: entry.content,
      state: entry.status,
    }))
    this.tasksChanged = true
  }

  /** Сжатие разговора: карточка по id сжатия, неудачное - строкой ошибки. */
  private compaction(compactionId: string, status: string, error: string): void {
    const id = `${this.own.idPrefix}compact-${compactionId}`
    const known = this.store.get(id)

    this.closeText()

    if (status !== 'failed') return this.store.put(compactItem(id, known, status, this.own.now()))
    if (known) this.store.removeOne(id)
    this.addNotice('cli-error', error)
  }

  protected override closeText(): void {
    const open = this.open

    this.open = null

    if (!open || open.kind === 'user') return

    const known = this.store.get(open.id)

    if (known && (known.kind === 'assistant' || known.kind === 'thinking') && known.streaming) {
      this.store.put({ ...known, streaming: false })
    }
  }
}
