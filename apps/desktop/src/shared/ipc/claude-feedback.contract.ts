import type {
  FeedbackLink,
  FeedbackState,
  FeedbackOutcome,
  FeedbackSendRequest,
} from '../claude-feedback'

/**
 * Часть контракта (contract.ts) про обратную связь автору: вложения (выбирает и держит
 * главный процесс), отладочный отчёт, отправка и ссылки сердечка и карточки автора.
 * Отдельным файлом по области: общий контракт перерос лимит строк. В InvokeContract и
 * INVOKE_CHANNELS входит целиком, правила те же (.claude/rules/ipc-contract.md).
 */
export type ClaudeFeedbackInvokeContract = {
  /** Вложения, выбранные раньше: экран, открытый снова, находит список, где оставил. */
  'feedback:state': { request: void; response: FeedbackState }
  /** Системный выбор файлов; что не встало в список - счётом в note. Отмена - без изменений. */
  'feedback:attach': { request: void; response: FeedbackState }
  'feedback:detach': { request: { id: string }; response: FeedbackState }
  /**
   * Отладочный отчёт целиком, ровно тот, что уедет: версии, очертания разговора без его
   * текста, журнал панели. conversationId null - вкладки нет.
   */
  'feedback:report': { request: { conversationId: string | null }; response: string }
  /** Отправить. Почта запоминается до запроса: она от человека, а не от исхода сети. */
  'feedback:send': { request: FeedbackSendRequest; response: FeedbackOutcome }
  /** Открыть в браузере страницу сердечка или карточки автора; false - не открылась. */
  'feedback:openLink': { request: { link: FeedbackLink }; response: boolean }
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const CLAUDE_FEEDBACK_CHANNELS = {
  'feedback:state': true,
  'feedback:attach': true,
  'feedback:detach': true,
  'feedback:report': true,
  'feedback:send': true,
  'feedback:openLink': true,
} satisfies Record<keyof ClaudeFeedbackInvokeContract, true>
