import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

/** Иконка в строке ленты - как глиф кнопки sm. */
export const ROW_ICON_SIZE = 14

export const ROW_ICON_STROKE = 1.75

/** Запас у низа: докрутил вниз ближе - лента снова держится у низа и новая строка прокрутит к себе. */
export const STICK_THRESHOLD_PX = 96

/** Цвет метки проверенного файла по решению проверяющего (ADR 0302). */
export const CHECKED_FILE_TONES: Readonly<Record<string, BadgeTone>> = {
  ready: 'success',
  refused: 'danger',
  unchecked: 'warning',
}
