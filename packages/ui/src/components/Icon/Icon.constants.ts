/**
 * Шкала глифов lucide в пикселях - та же, что --size-icon-xs / sm / md в tokens.css (сверяет тест
 * icon-scale.test.ts в витрине): lucide принимает число, а не CSS-переменную. Примитивы и фичи
 * берут размер отсюда, а не пишут число; своё имя по роли (ROW_ICON_SIZE) - со значением шкалы.
 */
export const ICON_SCALE = { xs: 12, sm: 14, md: 16 } as const

/** Толщина линии глифа. */
export const ICON_STROKE = 1.75

/** Толщина стрелок и галочек: мелкий знак тонкой линией теряется. */
export const ICON_STROKE_BOLD = 2
