import { ICON_SCALE, ICON_STROKE } from '../Icon/Icon.constants'

export const MENU_ICON_SIZE = ICON_SCALE.md

export const MENU_ICON_STROKE_WIDTH = ICON_STROKE

/** Роль пункта-варианта: скринридер скажет «переключатель» или «флажок». */
export const MENU_ITEM_ROLE = { single: 'menuitemradio', multiple: 'menuitemcheckbox' } as const
