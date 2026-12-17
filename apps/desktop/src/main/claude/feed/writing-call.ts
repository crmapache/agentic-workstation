import type { ToolInput, ToolDrafting } from '@shared/conversation-feed'

import { PartialInput } from './partial-input'
import { claudeToolAction } from './tool-action'

/** Поле, чьи строки считаются, пока модель его пишет: файл записи, новая версия правки. */
const COUNTED_FIELDS: Readonly<Record<string, string>> = {
  Write: 'content',
  Edit: 'new_string',
  NotebookEdit: 'new_source',
}

/** Тело правки и записи: в строку вызова оно не идёт - строке нужна цель, а не содержимое. */
const BODY_FIELDS = new Set(['content', 'old_string', 'new_string', 'new_source', 'edits'])

/** Что строка вызова показывает, пока он пишется: вход для вида действия и счёт строк. */
export type WritingView = { input: ToolInput; drafting: ToolDrafting }

/**
 * Вызов, который модель пишет (ADR 0225, 0226). У агента строке нужен весь вход: поручение, тип и
 * задание, которое раскрытая строка печатает по буквам. У остальных - цель: путь, когда он дописан
 * (полпути ссылкой - ссылка в никуда), первая строка команды, когда она дописана, и сколько строк
 * файла или правки уже написано. Тело в ленту не идёт: сорок тысяч знаков на каждом куске гоняли
 * бы окно и телефон впустую.
 */
export class WritingCall {
  private readonly input = new PartialInput()
  private readonly whole: boolean
  private shown = ''

  constructor(private readonly name: string) {
    this.whole = claudeToolAction(name, {}).kind === 'agent'
  }

  /** Кусок входа; что теперь показать строке - или null, если для неё ничего не поменялось. */
  push(chunk: string): WritingView | null {
    this.input.push(chunk)

    const view: WritingView = {
      input: this.whole ? { ...this.input.fields } : this.head(),
      drafting: { lines: this.lines() },
    }
    const key = JSON.stringify(view)

    if (key === this.shown) return null

    this.shown = key

    return view
  }

  /** Цель вызова: дописанные строки целиком, недописанная - только законченная первая строка. */
  private head(): ToolInput {
    const head: Record<string, string> = {}

    for (const [key, value] of Object.entries(this.input.fields)) {
      if (BODY_FIELDS.has(key)) continue

      const end = value.indexOf('\n')

      if (this.input.closed.has(key)) head[key] = value
      else if (end >= 0) head[key] = value.slice(0, end)
    }

    return head
  }

  private lines(): number {
    const field = COUNTED_FIELDS[this.name]
    const text = field ? this.input.fields[field] : undefined

    if (!field || !text) return 0

    return (this.input.breaks[field] ?? 0) + (text.endsWith('\n') ? 0 : 1)
  }
}
