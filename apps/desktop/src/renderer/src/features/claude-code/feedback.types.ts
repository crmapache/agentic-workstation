import type { FeedbackKind, FeedbackLeft, FeedbackFailure } from '@shared/claude-feedback'

/**
 * Чем кончилась последняя попытка - фактом, а не фразой: фразу собирает экран в момент
 * отрисовки. sent - ушло всё; partly - ушло, но что-то осталось (и это названо: «спасибо»
 * поверх письма без главного вложения хуже отказа); failed - не ушло.
 */
export type FeedbackResult =
  | { kind: 'sent' }
  | { kind: 'partly'; left: FeedbackLeft[] }
  | { kind: 'failed'; failure: FeedbackFailure; status: number | null }

/**
 * Черновик отзыва. Живёт над экраном, а не в нём: уход на предпросмотр отчёта снимает
 * экран, и написанное пропало бы. email null - человек поля не трогал и видит
 * запомненную почту; пустая строка - стёр нарочно (написать анонимно), и подставлять
 * запомненную обратно нельзя.
 */
export type FeedbackDraft = {
  kind: FeedbackKind
  text: string
  email: string | null
  /** Приложить отчёт. Включён по умолчанию: баг без него обычно не на что ответить. */
  logs: boolean
  sending: boolean
  result: FeedbackResult | null
}

/** Что мешает отправить: пусто, длинно, много файлов, тяжело. */
export type FeedbackProblem = 'empty' | 'tooLong' | 'tooMany' | 'tooHeavy'
