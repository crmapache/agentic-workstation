import type { FeedItem, NoticeCode, ToolFeedItem } from '@shared/claude-feed'

import { shortHash } from './diagnostics-log'
import { PATH_HASH_CHARS, REPORT_MAX_REASON } from './feedback.constants'

/**
 * Разговор в отчёте - столбцом событий, и ни слова из него. Лента - это весь разговор:
 * что человек написал, что модель ответила, содержимое прочитанных файлов. Поэтому из неё
 * ничего не копируется: каждый элемент читается ради формы (вид, имя инструмента, размер,
 * исход, время), и строка пишется из этих фактов. Поля читаются белым списком: новое поле
 * ленты в отчёт не попадёт, пока его не добавят сюда нарочно.
 */

/** Поля входа инструмента, где известно лежит путь. Остальное во входе не читается. */
const PATH_FIELDS = ['file_path', 'path', 'notebook_path', 'filePath'] as const

/**
 * Отметки, у которых подробность - код выхода или текст ошибки CLI. У остальных она
 * называет разговор-источник форка или id сессии - это в отчёт не идёт.
 */
const NOTICE_DETAILS: ReadonlySet<NoticeCode> = new Set<NoticeCode>([
  'start-failed',
  'process-exited',
  'cli-error',
  'not-logged-in',
  'rate-limited',
  'fast',
  'outranked',
])

const encoder = new TextEncoder()

const bytesOf = (text: string): number => encoder.encode(text).length

/** Размер словами отчёта. Числа - без локали: отчёт читают на другой машине. */
const sizeText = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const secondsText = (ms: number): string =>
  ms >= 100_000 ? `${Math.floor(ms / 1000)}s` : `${(ms / 1000).toFixed(1)}s`

const chars = (length: number): string => (length > 0 ? `  ${length} chars` : '')

/** Файл, о котором вызов, - хэшем; поля не из списка не трогаются вовсе. */
const subjectOf = (input: ToolFeedItem['input']): string => {
  const path = PATH_FIELDS.map((field) => input[field]).find(
    (value): value is string => typeof value === 'string' && value.length > 0,
  )

  return path ? `  f:${shortHash(path, PATH_HASH_CHARS)}` : ''
}

/** Вызов: какой инструмент, сколько ушло на вход, о каком файле, чем кончился и за сколько. */
const toolShape = (item: ToolFeedItem): string => {
  const input = bytesOf(JSON.stringify(item.input))
  const out = item.result ? `  out ${sizeText(bytesOf(item.result.text))}` : ''
  const took =
    item.startedAt > 0 && item.endedAt >= item.startedAt
      ? `  ${secondsText(item.endedAt - item.startedAt)}`
      : ''
  const closed = item.closedReason ? ` (${item.closedReason})` : ''
  const task = item.task
    ? `  ${item.task.kind}${item.task.background ? ' background' : ''}${item.task.outcome ? ` ${item.task.outcome}` : ''}`
    : ''

  return `${item.name || 'tool'}  in ${sizeText(input)}${subjectOf(item.input)}  ${item.status}${closed}${out}${took}${task}`
}

/** Что элемент ленты значит - словами, которые ничего не выдают. */
const shapeOf = (item: FeedItem, scrub: (text: string) => string): string => {
  switch (item.kind) {
    case 'user':
      return `prompt${chars(item.text.length)}${item.images.length > 0 ? `  ${item.images.length} images` : ''}${item.steering ? '  mid-turn' : ''}`
    case 'assistant':
      return `text${chars(item.text.length)}`
    case 'thinking':
      return `thinking${chars(item.text.length)}${item.tokens > 0 ? `  ~${item.tokens} tokens` : ''}`
    case 'tool':
      return toolShape(item)
    case 'turn':
      return `turn ended${item.isError ? '  failed' : ''}${item.interrupted ? '  stopped' : ''}  ${secondsText(item.durationMs)}${item.changes.length > 0 ? `  ${item.changes.length} files changed` : ''}`
    case 'notice': {
      const detail = NOTICE_DETAILS.has(item.code) && item.detail ? scrub(item.detail) : ''

      return `notice ${item.code}${detail ? `  ${detail.slice(0, REPORT_MAX_REASON)}` : ''}`
    }
    case 'shell':
      return `shell  ${item.status}${item.exitCode === null ? '' : ` exit ${item.exitCode}`}  out ${sizeText(bytesOf(item.stdout))}${item.stderr ? `  err ${sizeText(bytesOf(item.stderr))}` : ''}`
    case 'compact':
      return `compact${item.trigger ? ` ${item.trigger}` : ''}${item.preTokens > 0 ? `  ${item.preTokens} -> ${item.postTokens} tokens` : ''}${item.pending ? '  running' : `  ${secondsText(item.durationMs)}`}`
    case 'retry':
      return `api retry  ${item.attempt}/${item.maxRetries || '?'}  ${item.reason}${item.outcome ? `  ${item.outcome}` : '  waiting'}`
    case 'model':
      return `model switch  ${item.from || '?'} -> ${item.to || '?'}`
    case 'limit':
      return `limit ${item.state}${item.window ? ` ${item.window}` : ''}`
  }
}

/** Когда элемент случился, если лента это знает; 0 - не знает. */
const timeOf = (item: FeedItem): number => {
  switch (item.kind) {
    case 'user':
      return item.time
    case 'tool':
    case 'compact':
    case 'retry':
      return item.startedAt
    default:
      return 0
  }
}

/**
 * Разговор столбцом, со временем от первого известного момента: читают здесь «сколько
 * оно висело, прежде чем упасть», а на это отвечает вычитание. Шаги субагентов - с
 * отступом под своим вызовом.
 */
export const outlineOf = (
  items: readonly FeedItem[],
  scrub: (text: string) => string,
): string[] => {
  const start = items.map(timeOf).find((time) => time > 0) ?? 0

  return items.map((item) => {
    const time = timeOf(item)
    const stamp = (start > 0 && time > 0 ? `+${secondsText(time - start)}` : '').padEnd(9)

    return `${stamp}${item.parentToolUseId ? '  · ' : ''}${shapeOf(item, scrub)}`
  })
}
