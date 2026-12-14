import type { ImageAttachment } from '@shared/conversation'
import type { FeedItem, TaskEntry, ClosedReason, ToolFeedItem } from '@shared/conversation-feed'

import { PlainFeedBuilder } from '../../agents/feed/plain-feed-builder'
import { codeModeRows, CODE_MODE_TOOL } from './code-mode'
import type { ToolContext, OpenCodeFileChange } from './opencode-tools'
import {
  openCodeToolName,
  openCodeToolAction,
  openCodeToolResult,
  openCodeFileChanges,
} from './opencode-tools'

/** Чем кончился ход OpenCode (`session.execution.*`). */
export type OpenCodeTurnEnd = { status: 'succeeded' | 'failed' | 'interrupted'; error: string }

/** Текст или размышление сообщения модели: id сообщения и номер части. */
type TextKey = { messageId: string; ordinal: number }

/** Строка файла правки: новый файл - запись, прочие - правка. */
const fileAction = (file: OpenCodeFileChange) =>
  file.created
    ? ({ kind: 'write', path: file.path, preview: file.hunks, lines: 0 } as const)
    : ({ kind: 'edit', path: file.path, preview: file.hunks } as const)

/**
 * Лента разговора OpenCode (ADR 0084): события сервера (`session.*`) - в общие элементы ленты.
 * Ответ и размышление растут кусками, вызов идёт от имени к входу и к итогу, конец хода -
 * строка хода с файлами. Общее с Codex и агентами ACP (сообщение человека, отметки, конец и
 * обрыв хода) - в PlainFeedBuilder.
 */
export class OpenCodeFeedBuilder extends PlainFeedBuilder {
  private compactTrigger: 'manual' | 'auto' = 'auto'
  /** Идущее сжатие: его карточка закроется событием конца. */
  private compactId = ''
  /** Сессии субагентов, чей ход идёт. */
  private readonly subagents = new Set<string>()

  /**
   * context - имена серверов MCP процесса и папка проекта (opencode-tools.ts).
   * idPrefix - у страницы истории: её строки хода и отметки не совпадут с живыми.
   */
  constructor(
    thumbnail: (image: ImageAttachment) => string = () => '',
    now: () => number = Date.now,
    private readonly context: () => ToolContext = () => ({ servers: [], root: '' }),
    idPrefix = '',
  ) {
    super(thumbnail, now, idPrefix)
  }

  /**
   * Субагенты OpenCode 2.3.2 работают в фоне: вызов `subagent` отвечает сразу, ход разговора
   * может кончиться раньше них, а их конец будит разговор новым ходом. Пока хоть один идёт,
   * разговор работает: не спит и не перезапускается.
   */
  override get hasBackgroundWork(): boolean {
    return this.subagents.size > 0
  }

  /** Субагент (его сессия) начал или кончил ход. */
  subagentRunning(sessionId: string, running: boolean): void {
    if (running) this.subagents.add(sessionId)
    else this.subagents.delete(sessionId)
  }

  /** Идущие субагенты: Stop останавливает и их. */
  get runningSubagents(): string[] {
    return [...this.subagents]
  }

  /** Кусок ответа (`session.text.delta`) или размышления (`session.reasoning.delta`). */
  appendText(kind: 'assistant' | 'thinking', key: TextKey, delta: string): void {
    const id = this.textId(kind, key)
    const known = this.store.get(id)
    const before =
      known && (known.kind === 'assistant' || known.kind === 'thinking') ? known.text : ''

    this.store.put(
      kind === 'assistant'
        ? { kind, id, parentToolUseId: null, text: before + delta, streaming: true }
        : { kind, id, parentToolUseId: null, text: before + delta, streaming: true, tokens: 0 },
    )
  }

  /** Текст кончился (`session.text.ended`, `session.reasoning.ended`): его полный текст. */
  endText(kind: 'assistant' | 'thinking', key: TextKey, full: string): void {
    const id = this.textId(kind, key)
    const known = this.store.get(id)
    const text =
      full || (known && (known.kind === 'assistant' || known.kind === 'thinking') ? known.text : '')

    if (!text.trim()) {
      if (known) this.store.removeOne(id)

      return
    }

    this.store.put(
      kind === 'assistant'
        ? { kind, id, parentToolUseId: null, text, streaming: false }
        : { kind, id, parentToolUseId: null, text, streaming: false, tokens: 0 },
    )
  }

  /** Модель начала вызов (`session.tool.input.started`): имя есть, входа ещё нет. */
  toolStarted(id: string, name: string): void {
    if (this.store.get(id)) return

    this.store.put({
      kind: 'tool',
      id,
      parentToolUseId: null,
      name,
      input: {},
      action: openCodeToolAction(name, {}, this.context()),
      status: 'running',
      result: null,
      startedAt: this.now(),
      endedAt: 0,
      closedReason: null,
    })
  }

  /** Вход вызова (`session.tool.called`): действие - уже по нему. */
  toolCalled(id: string, name: string, input: Record<string, unknown>): void {
    this.toolStarted(id, name)
    this.updateTool(id, (tool) => ({
      ...tool,
      input,
      action: openCodeToolAction(tool.name, input, this.context()),
    }))
  }

  /**
   * Ход вызова (`session.tool.progress`): у `execute` Code Mode - вызовы коннекторов, которые
   * код уже сделал (code-mode.ts).
   */
  toolProgress(id: string, data: Record<string, unknown>): void {
    this.codeModeCalls(id, data, 0)
  }

  /**
   * Итог вызова (`session.tool.success` / `failed`). `patch` на несколько файлов - строкой на
   * файл, как правка Codex: строка хода и откат считают файлы по строкам ленты. `execute` -
   * строкой на вызов коннектора.
   */
  toolEnded(id: string, data: Record<string, unknown>, failed: boolean): void {
    const known = this.store.get(id)
    const files = openCodeFileChanges(data, this.context().root)
    const split =
      known?.kind === 'tool' && openCodeToolName(known.name) === 'patch' && files.length > 1
    const [first, ...others] = files
    const result = openCodeToolResult(data, failed, split ? files.slice(0, 1) : files)
    const endedAt = this.now()

    this.updateTool(id, (tool) => ({
      ...tool,
      ...(split && first && { action: fileAction(first) }),
      // Отказ человека остаётся отказом: следом OpenCode шлёт сбой вызова.
      status: tool.status === 'denied' ? 'denied' : result.isError ? 'error' : 'done',
      result,
      endedAt,
    }))
    this.codeModeCalls(id, data, endedAt)

    if (!split || known?.kind !== 'tool') return

    for (const [index, file] of others.entries()) {
      const part = openCodeToolResult({ ...data, content: [] }, failed, [file])

      this.store.put({
        ...known,
        id: `${id}#${index + 1}`,
        action: fileAction(file),
        status: part.isError ? 'error' : 'done',
        result: part,
        endedAt,
      })
    }
  }

  /** Вызов не разрешён (ответ «нет» на вопрос разрешения). */
  toolDenied(id: string): void {
    this.updateTool(id, (tool) => ({ ...tool, status: 'denied', endedAt: this.now() }))
  }

  /** Человек попросил сжать (/compact): следующее сжатие - его. */
  compactRequested(): void {
    this.compactTrigger = 'manual'
  }

  /**
   * Сжатие разговора (`session.compaction.*`): у событий нет своего id - каждое сжатие
   * получает свой, иначе второе встало бы на место первого. Сжатие не вышло - карточка уходит,
   * причина - строкой ошибки.
   */
  compaction(phase: 'started' | 'ended' | 'failed', error = ''): void {
    const id = phase === 'started' || !this.compactId ? this.nextId('compact') : this.compactId
    const known = this.store.get(id)
    const startedAt = known?.kind === 'compact' ? known.startedAt : this.now()
    const trigger = this.compactTrigger

    this.compactId = phase === 'started' ? id : ''
    if (phase !== 'started') this.compactTrigger = 'auto'

    if (phase === 'failed') {
      if (known) this.store.removeOne(id)
      this.addNotice('cli-error', error)

      return
    }

    this.store.put({
      kind: 'compact',
      id,
      parentToolUseId: null,
      pending: phase === 'started',
      startedAt,
      trigger,
      preTokens: 0,
      postTokens: 0,
      durationMs: phase === 'ended' ? this.now() - startedAt : 0,
    })
  }

  /** Запрос модели повторится (`session.retry.scheduled`): отметка с причиной. */
  retrying(message: string): void {
    this.addNotice('cli-error', message)
  }

  /** Ход кончился: незаконченное закрыто, строка хода с файлами; ошибка - строкой. */
  turnCompleted(end: OpenCodeTurnEnd): void {
    this.finishTurn({
      interrupted: end.status === 'interrupted',
      isError: end.status === 'failed',
      notices: end.error ? [['cli-error', end.error]] : [],
    })
  }

  /** Процесс кончился или заменён: его субагенты кончились с ним. */
  override abortBackground(reason: ClosedReason = 'exited'): void {
    this.subagents.clear()
    super.abortBackground(reason)
  }

  drain(): { upserts: FeedItem[]; removes: string[]; tasks?: TaskEntry[] | undefined } {
    return { upserts: this.store.drainTouched(), removes: this.store.drainRemoved() }
  }

  private textId(kind: 'assistant' | 'thinking', key: TextKey): string {
    return `${key.messageId}:${kind === 'assistant' ? 'text' : 'think'}:${key.ordinal}`
  }

  private updateTool(id: string, change: (tool: ToolFeedItem) => ToolFeedItem): void {
    this.store.update(id, 'tool', change)
  }

  /** Строки вызовов коннекторов `execute` по `metadata.toolCalls`; endedAt 0 - код идёт. */
  private codeModeCalls(id: string, data: Record<string, unknown>, endedAt: number): void {
    const tool = this.store.get(id)

    if (tool?.kind !== 'tool' || openCodeToolName(tool.name) !== CODE_MODE_TOOL) return

    for (const row of codeModeRows(tool, data['metadata'], this.context().servers, endedAt)) {
      this.store.put(row)
    }
  }
}
