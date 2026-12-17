/**
 * accent - обычный ход. Остальное - ступени шкалы (контекст разговора, лимит) по мере
 * заполнения: success - запаса много, warning - быстрее нормы, high - близко к пределу,
 * danger - предел. Ступени красятся ролями --color-gauge-*: режим спокойных цветов
 * приглушает их, не трогая ход.
 */
export type ProgressBarTone = 'success' | 'accent' | 'warning' | 'high' | 'danger'

/**
 * Тон шага в полосе по шагам - его состояние, как у метки (ADR 0006): success - сделан, warning -
 * идёт сам, accent - ждёт человека, danger - не сделан, neutral - стоит (остановлен, пауза),
 * rest - ещё не начат (дорожка).
 */
export type ProgressStepTone = 'success' | 'warning' | 'accent' | 'danger' | 'neutral' | 'rest'

/** Шаг полосы: ключ для React и тон состояния. */
export type ProgressStep = { key: string; tone: ProgressStepTone }

export type ProgressBarProps = {
  /**
   * Доля готового, от 0 до 1. Нет - доля неизвестна: по дорожке бежит отрезок. Только для
   * долгого ожидания, где долю взять неоткуда (модель пишет сценарий минуты).
   */
  value?: number | undefined
  /** Подпись для скринридера: что именно идёт. */
  label: string
  tone?: ProgressBarTone | undefined
  /**
   * Ход по шагам (очередь сценариев, ADR 0231): кусок на шаг тоном его состояния, по порядку шагов,
   * через зазор фона. Видно и сколько готово, и где что встало. С ним value и tone не нужны.
   */
  steps?: readonly ProgressStep[] | undefined
}
