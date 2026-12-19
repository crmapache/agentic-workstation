import type { AvatarSize } from './Avatar.types'

// Знак в значке - чуть больше его букв: глиф в 12 пикселях читается вровень с двумя буквами
// кегля 2xs в квадрате значка. У xs - на ступень мельче, у lg - как иконка в крупной плашке окна
// (IconPlaque lg), на месте которой он стоит.
export const AVATAR_ICON_SIZE: Record<AvatarSize, number> = { xs: 11, sm: 12, md: 16, lg: 18 }

export const AVATAR_ICON_STROKE_WIDTH = 2
