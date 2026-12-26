/**
 * Уборка ленты уведомлений ИИ (ADR 0290): что прошло, уже решилось или ничего не требует, уходит в
 * закрытые, важное остаётся. Ведёт её главный процесс, поэтому окно и телефон видят одну и ту же.
 */

/** Почему уборки не вышло: модель не ответила (detail - её слова) или сбой самой IDE. */
export type InboxTidyError = 'noAnswer' | 'failed'

/**
 * Состояние уборки. working - ИИ разбирает ленту; done - кончилась: сколько закрыто и есть ли ещё
 * что возвращать; failed - отказ, лента нетронута.
 */
export type InboxTidy =
  | { state: 'working' }
  | { state: 'done'; cleared: number; canUndo: boolean }
  | { state: 'failed'; error: InboxTidyError; detail: string }

/** Отметка на закрытом уборкой: почему - словами ИИ - и было ли прочитано до неё. */
export type InboxTidied = { reason: string; wasRead: boolean }
