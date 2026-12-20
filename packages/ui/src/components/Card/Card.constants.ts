import { ICON_SCALE, ICON_STROKE } from '../Icon/Icon.constants'

// Иконка в шапке - размером с подпись капсом рядом: ступень sm шкалы иконок.
export const CARD_ICON_SIZE = ICON_SCALE.sm

export const CARD_ICON_STROKE_WIDTH = ICON_STROKE

/**
 * Свои контролы внутри нажимаемой площади (карточка, строка списка): их нажатие - их действие, а
 * не площади. Поля и подписи к ним тоже: щелчок в них ставит каретку, а не уводит со страницы.
 * Панель, открытая кнопкой внутри площади, стоит поверх окна, а в дереве лежит здесь: её поле - не
 * площадь.
 */
export const AREA_CONTROLS =
  'button, a, input, textarea, select, label, [role="button"], [role="menuitem"], [role="option"], [role="tab"], [contenteditable="true"], [popover]'
