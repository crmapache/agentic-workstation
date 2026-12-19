import { ICON_SCALE, ICON_STROKE } from '../Icon/Icon.constants'

export const MENU_ICON_SIZE = ICON_SCALE.md

export const MENU_ICON_STROKE_WIDTH = ICON_STROKE

/** Роль пункта-варианта: скринридер скажет «переключатель» или «флажок». */
export const MENU_ITEM_ROLE = { single: 'menuitemradio', multiple: 'menuitemcheckbox' } as const

/**
 * Почему замер выравнивания не судит значок пункта с пояснением по первой строке: значок, плитка
 * и отметка выбора стоят по середине двух строк (подпись и пояснение), как в ACC; у первой строки
 * - только при wrapDescription, где пояснение переносится и пункт растёт.
 */
export const TWO_ROW_ALIGN_IGNORE =
  'Значок пункта с пояснением стоит по середине двух строк (подпись и пояснение), как в ACC; у первой строки - только при wrapDescription'
