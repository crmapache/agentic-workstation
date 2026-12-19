import type { ImageAttachment } from '@shared/conversation'
import type { FeedItem, TaskEntry } from '@shared/conversation-feed'

import { PlainFeedBuilder } from '../../agents/feed/plain-feed-builder'
import { withCitationLinks } from './codex-citations'
import { plainThought, CodexThoughts } from './codex-thoughts'
import type { CodexItem } from './codex-tools'
import { toolItemsOf } from './codex-tools'

/** Шаг плана Codex (`turn/plan/updated`) - задача списка над полем. */
export type CodexPlanStep = { step: string; status: string }

/** Чем кончился ход Codex (`turn/completed`). */
export type CodexTurnEnd = { status: string; error: string }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((part): part is string => typeof part === 'string') : []

const TASK_STATES: Record<string, TaskEntry['state']> = {
  pending: 'pending',
  inProgress: 'in_progress',
  completed: 'completed',
}

/**
 * Лента разговора Codex (ADR 0083): элементы потока app-server - в общие элементы ленты.
 * Ответ и размышления растут кусками, пока элемент не кончился; ссылки Codex на файлы в ответе -
 * ссылками Markdown (codex-citations.ts); вызовы - из codex-tools.ts; конец хода - строка хода с
 * файлами. Общее с открытыми моделями и агентами ACP (сообщение
 * человека, отметки, конец и обрыв хода) - в PlainFeedBuilder.
 */
export class CodexFeedBuilder extends PlainFeedBuilder {
  private readonly startedAt = new Map<string, number>()
  private readonly thoughts = new CodexThoughts()
  /**
   * Ответ как его пишет Codex, пока он идёт: лента держит его уже со ссылками, а директива
   * ссылки может прийти по кускам - дописывать надо сырой текст.
   */
  private readonly said = new Map<string, string>()
  /** Чьё следующее сжатие: человек попросил (/compact) или Codex сжал сам у края окна. */
  private compactTrigger: 'manual' | 'auto' = 'auto'
  private taskEntries: TaskEntry[] = []
  private tasksChanged = false

  /** idPrefix - у страницы истории: её строки хода и отметки не совпадут с живыми. */
  constructor(
    thumbnail: (image: ImageAttachment) => string = () => '',
    now: () => number = Date.now,
    idPrefix = '',
  ) {
    super(thumbnail, now, idPrefix)
  }

  get tasks(): TaskEntry[] {
    return this.taskEntries
  }

  /** Элемент начался или обновился; done - кончился (`item/completed`). */
  putItem(item: CodexItem, parent: string | null, done: boolean): void {
    const at = this.now()
    const startedAt = this.startedAt.get(item.id) ?? at

    this.startedAt.set(item.id, startedAt)

    if (item.type === 'agentMessage') return this.putText('assistant', item, parent, done)
    if (item.type === 'reasoning') return this.putText('thinking', item, parent, done)

    if (item.type === 'contextCompaction') {
      const trigger = this.compactTrigger

      if (done) this.compactTrigger = 'auto'

      return this.store.put({
        kind: 'compact',
        id: item.id,
        parentToolUseId: parent,
        pending: !done,
        startedAt,
        trigger,
        preTokens: 0,
        postTokens: 0,
        durationMs: done ? at - startedAt : 0,
      })
    }

    for (const tool of toolItemsOf(item, { parent, startedAt, endedAt: at })) this.store.put(tool)
  }

  /**
   * Кусок ответа или размышления по ходу (`item/agentMessage/delta`, `item/reasoning/*Delta`);
   * part - номер части рассуждения, новая часть идёт абзацем.
   */
  appendText(
    itemId: string,
    kind: 'assistant' | 'thinking',
    delta: string,
    parent: string | null,
    part = 0,
  ): void {
    if (kind === 'thinking') {
      const text = this.thoughts.append(itemId, delta, part)

      this.store.put({
        kind,
        id: itemId,
        parentToolUseId: parent,
        text,
        streaming: true,
        tokens: 0,
      })

      return
    }

    const known = this.store.get(itemId)
    const raw = (this.said.get(itemId) ?? (known?.kind === 'assistant' ? known.text : '')) + delta

    this.said.set(itemId, raw)
    this.store.put({
      kind,
      id: itemId,
      parentToolUseId: parent,
      text: withCitationLinks(raw, true),
      streaming: true,
    })
  }

  /** Человек попросил сжать (/compact): следующее сжатие - его, после - снова Codex сам. */
  compactRequested(): void {
    this.compactTrigger = 'manual'
  }

  /** План Codex - список задач над полем. */
  planUpdated(steps: readonly CodexPlanStep[]): void {
    this.taskEntries = steps.map((step, index) => ({
      id: String(index + 1),
      subject: step.step,
      activeForm: step.step,
      state: TASK_STATES[step.status] ?? 'pending',
    }))
    this.tasksChanged = true
  }

  /** Запрос повторяется (`error` с willRetry): отметка с причиной словами Codex. */
  retrying(message: string): void {
    this.addNotice('cli-error', message)
  }

  /** Ход кончился: незаконченное закрыто, строка хода с файлами; ошибка - строкой. */
  turnCompleted(end: CodexTurnEnd): void {
    this.finishTurn({
      interrupted: end.status === 'interrupted',
      isError: end.status === 'failed',
      notices: end.error ? [['cli-error', end.error]] : [],
    })
  }

  drain(): { upserts: FeedItem[]; removes: string[]; tasks?: TaskEntry[] | undefined } {
    const upserts = this.store.drainTouched()
    const removes = this.store.drainRemoved()
    const tasks = this.tasksChanged ? this.taskEntries : undefined

    this.tasksChanged = false

    return { upserts, removes, tasks }
  }

  private putText(
    kind: 'assistant' | 'thinking',
    item: CodexItem,
    parent: string | null,
    done: boolean,
  ) {
    const known = this.store.get(item.id)
    const own =
      kind === 'assistant'
        ? withCitationLinks(typeof item['text'] === 'string' ? item['text'] : '', !done)
        : plainThought([...strings(item['summary']), ...strings(item['content'])].join('\n\n'))
    const text =
      own || (known && (known.kind === 'assistant' || known.kind === 'thinking') ? known.text : '')

    if (done) {
      this.thoughts.forget(item.id)
      this.said.delete(item.id)
    }

    // Пустое (Codex открыл сообщение и не написал в нём ничего, например в ревью) - не пузырь.
    if (!text.trim()) {
      if (done && known) this.store.removeOne(item.id)

      return
    }

    this.store.put(
      kind === 'assistant'
        ? { kind, id: item.id, parentToolUseId: parent, text, streaming: !done }
        : { kind, id: item.id, parentToolUseId: parent, text, streaming: !done, tokens: 0 },
    )
  }
}

export const isCodexItem = (value: unknown): value is CodexItem =>
  isRecord(value) && typeof value['type'] === 'string' && typeof value['id'] === 'string'
