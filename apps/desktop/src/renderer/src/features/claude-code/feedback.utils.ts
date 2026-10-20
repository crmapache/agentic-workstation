import type {
  FeedbackKind,
  FeedbackOutcome,
  FeedbackPickNote,
  FeedbackAttachment,
} from '@shared/claude-feedback'
import {
  FEEDBACK_MAX_FILES,
  FEEDBACK_MAX_TEXT_CHARS,
  FEEDBACK_MAX_TOTAL_BYTES,
} from '@shared/claude-feedback'

import type { FeedbackResult, FeedbackProblem } from './feedback.types'

const KILOBYTE = 1024
const MEGABYTE = 1024 * 1024

/**
 * Отчёту есть что описать только у бага: он рассказ о том, что пошло не так во вкладке, а у
 * идеи и привета такого момента нет - уехал бы технический слепок разговора, который
 * работал. Поэтому у них переключатель недоступен, а не просто выключен.
 */
export const logsFit = (kind: FeedbackKind): boolean => kind === 'bug'

export const totalBytes = (attachments: readonly FeedbackAttachment[]): number =>
  attachments.reduce((sum, file) => sum + file.bytes, 0)

/** Что мешает отправить; null - можно. Главный процесс проверит то же самое ещё раз. */
export const feedbackProblem = (
  text: string,
  attachments: readonly FeedbackAttachment[],
): FeedbackProblem | null => {
  if (!text.trim()) return 'empty'
  if (text.length > FEEDBACK_MAX_TEXT_CHARS) return 'tooLong'
  if (attachments.length > FEEDBACK_MAX_FILES) return 'tooMany'
  if (totalBytes(attachments) > FEEDBACK_MAX_TOTAL_BYTES) return 'tooHeavy'

  return null
}

/** Размер, как его читает человек: не «0.04 MB» и не «10.0 MB» для ровных десяти. */
export const humanBytes = (bytes: number): string => {
  if (bytes < KILOBYTE) return `${bytes} B`
  if (bytes < MEGABYTE) return `${Math.round(bytes / KILOBYTE)} KB`

  const megabytes = bytes / MEGABYTE
  const isRound = megabytes >= 10 && megabytes % 1 < 0.05

  return `${isRound ? Math.round(megabytes) : megabytes.toFixed(1)} MB`
}

/**
 * Имя файла в узкой панели - обрезано посередине: начало говорит, какой файл, конец - какого
 * вида, а многоточие, съевшее расширение, оставляет строку, которой может быть что угодно.
 */
export const shortName = (name: string, limit = 30): string =>
  name.length <= limit ? name : `${name.slice(0, limit - 13)}…${name.slice(-12)}`

/** Имя вкладки рядом с подписью - обрезано в конце: вкладку узнают по началу. */
export const shortTitle = (title: string, limit = 34): string =>
  title.length <= limit ? title : `${title.slice(0, limit - 1).trimEnd()}…`

/** Причины, по которым выбранное не встало в список, - только те, что случились. */
export const pickNoteEntries = (note: FeedbackPickNote): [keyof FeedbackPickNote, number][] =>
  (Object.entries(note) as [keyof FeedbackPickNote, number][]).filter(([, count]) => count > 0)

/** Ответ главного процесса - исходом для экрана: ушло, ушло не всё, не ушло. */
export const resultOf = (outcome: FeedbackOutcome): FeedbackResult => {
  if (!outcome.sent) return { kind: 'failed', failure: outcome.failure, status: outcome.status }

  return outcome.left.length > 0 ? { kind: 'partly', left: outcome.left } : { kind: 'sent' }
}
