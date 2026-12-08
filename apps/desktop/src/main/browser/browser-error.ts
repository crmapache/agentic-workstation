import type { BrowserErrorCode } from '@agentic-workstation/browser-protocol/protocol'

/**
 * Почему браузер не ответил: профиль не подключён, расширение не успело, вызов отменили, IDE
 * гасит связь - или отказ самого расширения (BrowserErrorCode).
 */
export type BrowserFailure =
  | 'profile-offline'
  | 'timeout'
  | 'aborted'
  | 'stopped'
  /** Chrome не нарисовал вкладку (фон, свёрнутое окно): картинки нет, ответом - снимок. */
  | 'not-painted'
  | BrowserErrorCode

/**
 * Отказ браузера. Текст понятен модели (английский, как весь вывод инструментов): шлюз
 * отдаёт его как ответ инструмента, а не роняет вызов.
 */
export class BrowserError extends Error {
  constructor(
    readonly code: BrowserFailure,
    message: string,
  ) {
    super(message)
  }
}

/**
 * Chrome не пускает агента во всю вкладку из-за кадра в ней (blocked-frame, ADR 0170): что делать
 * модели. Вкладку не отпускают - кадр может уйти (меню менеджера паролей закрылось).
 */
export const frameBlockedText = (reason: string): string =>
  `${reason} Nothing was done, and you keep this tab: Chrome lets the agent back in once that frame is gone (another extension, such as a password manager, may have put it there). Until then use the computer tools of the Computer Use connector for this tab.`
