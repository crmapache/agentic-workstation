import { ICON_SCALE, ICON_STROKE } from '../Icon/Icon.constants'
import type { SpinnerSize } from '../Spinner/Spinner.types'
import type { IconButtonMark, IconButtonSize } from './IconButton.types'

// Размер глифа - шкала иконок (Icon.constants.ts, она же --size-icon-* в tokens.css); touch -
// глиф под палец, крупнее шкалы.
export const ICON_SIZE: Record<IconButtonSize, number> = {
  xs: ICON_SCALE.xs,
  sm: ICON_SCALE.sm,
  md: ICON_SCALE.md,
  touch: 18,
}

export const ICON_STROKE_WIDTH = ICON_STROKE

// Больше девяти капля пишет «9+»: две цифры в капле 12 px не помещаются, а точное число ждущего
// видно в подсказке и на самом виде.
export const COUNT_MAX = 9

// Крутилка занятой кнопки - на месте глифа и не больше него.
export const BUSY_SPINNER_SIZE: Record<IconButtonSize, SpinnerSize> = {
  xs: 'sm',
  sm: 'sm',
  md: 'md',
  touch: 'md',
}

// Класс точки по тону: цвет повода, как у точки шестерёнки обновления IDE.
export const MARK_CLASS: Record<IconButtonMark, string> = {
  accent: 'markAccent',
  danger: 'markDanger',
}
