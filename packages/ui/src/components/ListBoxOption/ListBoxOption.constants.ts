import { ICON_SCALE, ICON_STROKE } from '../Icon/Icon.constants'

export const OPTION_ICON_SIZE = ICON_SCALE.md

export const OPTION_ICON_STROKE_WIDTH = ICON_STROKE

/**
 * Почему замер выравнивания не судит пояснение по середине варианта: оно мельче подписи и стоит на
 * её базовой линии (подписи одной строки - на одной линии), середину варианта держит подпись.
 */
export const DESCRIPTION_ALIGN_IGNORE =
  'Пояснение мельче подписи стоит на её базовой линии (подписи одной строки - на одной линии); середину варианта держит подпись'
