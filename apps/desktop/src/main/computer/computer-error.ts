/**
 * Почему действие на компьютере не сделано: человек взял мышь, поставил паузу или остановил,
 * компьютер занят другим разговором, окно не принимает ввод (Windows, приложение от имени
 * администратора), нет разрешения macOS, нет снимка, вызов отменён, под точкой не то, экран человек не
 * дал (declined, ADR 0322).
 */
export type ComputerFailure =
  | 'interrupted'
  | 'paused'
  | 'stopped'
  | 'declined'
  | 'busy'
  | 'blocked'
  | 'no-access'
  | 'no-shot'
  | 'cancelled'
  /** Под точкой в момент нажатия не то, что задумано (ADR 0119): нажатие не ушло. */
  | 'mismatch'
  /**
   * Экран ушёл из-под набора секрета, пока человек отвечал на вопрос хранилища (ADR 0173): не то
   * приложение впереди, не то поле, человек взялся за мышь. Набор не ушёл.
   */
  | 'moved'
  | 'failed'

/** Ошибка, текст которой модель поймёт и по которой поступит: шлюз отдаёт его как ответ. */
export class ComputerError extends Error {
  constructor(
    readonly code: ComputerFailure,
    message: string,
  ) {
    super(message)
  }
}

/** Причина обрыва действия: её кладут в AbortController.abort, рука и стол её узнают. */
export const abortReason = (code: ComputerFailure, message: string) =>
  new ComputerError(code, message)

/** Обрыв сигнала - в понятную модели ошибку: своя причина как есть, чужая - «отменён». */
export const asComputerError = (signal: AbortSignal): ComputerError =>
  signal.reason instanceof ComputerError
    ? signal.reason
    : new ComputerError('cancelled', 'The call was cancelled.')
