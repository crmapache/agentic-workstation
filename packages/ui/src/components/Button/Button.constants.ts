import { ICON_SCALE, ICON_STROKE, ICON_STROKE_BOLD } from '../Icon/Icon.constants'
import type { ButtonSize } from './Button.types'

// Размер глифа - ступенью шкалы иконок (Icon.constants.ts, она же --size-icon-* в tokens.css).
export const BUTTON_ICON_SIZE: Record<ButtonSize, number> = {
  sm: ICON_SCALE.xs,
  md: ICON_SCALE.sm,
  touch: ICON_SCALE.md,
}

export const BUTTON_ICON_STROKE_WIDTH = ICON_STROKE

// Стрелка меню мельче иконки слева, как у DropdownButton: она подсказка, а не содержание.
export const BUTTON_CHEVRON_SIZE: Record<ButtonSize, number> = {
  sm: 10,
  md: ICON_SCALE.xs,
  touch: ICON_SCALE.xs,
}

export const BUTTON_CHEVRON_STROKE_WIDTH = ICON_STROKE_BOLD
