import { isRecord } from '@shared/records'
import type {
  TrackerAuthor,
  TrackerResolution,
  TrackerAuthorSource,
} from '@shared/tracker-comments'

/**
 * Автор комментария и решения пункта в записи (ADR 0236, 0237): строкой - кто (человек или ИИ с
 * провайдером), отдельным полем - откуда агент (разговор, задание, сценарий). Две части, а не одна
 * строка: запись прежней версии несёт только строку и читается как раньше.
 */

const SOURCE_KINDS: readonly TrackerAuthorSource['kind'][] = ['chat', 'task', 'scenario']

/** Подпись откуда - не длиннее строки: имя вкладки или задания, а не текст. */
const SOURCE_TITLE_MAX = 200

/** Автор строкой поля записи: человек или ИИ с провайдером. */
export const authorText = (author: TrackerAuthor): string =>
  author.kind === 'person' ? 'person' : `ai:${author.provider}`

/** Откуда агент - полем записи; у человека и агента без источника - null. */
export const sourceValue = (author: TrackerAuthor): TrackerAuthorSource | null =>
  author.kind === 'ai' && author.via
    ? { ...author.via, title: author.via.title.slice(0, SOURCE_TITLE_MAX) }
    : null

/** Откуда агент из записи; битое и незнакомого вида - null. */
const sourceOf = (value: unknown): TrackerAuthorSource | null => {
  if (!isRecord(value)) return null

  const { kind, id, title } = value

  return SOURCE_KINDS.some((one) => one === kind) &&
    typeof id === 'string' &&
    typeof title === 'string'
    ? { kind: kind as TrackerAuthorSource['kind'], id, title }
    : null
}

/** Автор из полей записи; незнакомое (из более новой версии) - ИИ без провайдера. */
export const authorOf = (value: unknown, via?: unknown): TrackerAuthor => {
  if (value === 'person') return { kind: 'person' }

  const provider = typeof value === 'string' && value.startsWith('ai:') ? value.slice(3) : ''

  return { kind: 'ai', provider: provider || 'ai', via: sourceOf(via) }
}

/** Решение пункта полем записи. */
export const resolutionValue = (by: TrackerAuthor, at: number, text: string) => ({
  by: authorText(by),
  via: sourceValue(by),
  at,
  text,
})

/** Решение пункта из записи; битое - null. */
export const resolutionOf = (value: unknown): TrackerResolution | null => {
  if (!isRecord(value) || typeof value.at !== 'number') return null

  return {
    by: authorOf(value.by, value.via),
    at: value.at,
    text: typeof value.text === 'string' ? value.text : '',
  }
}
