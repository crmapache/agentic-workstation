/** Недель вперёд видно всегда, даже пустых: на них ставят новое. */
export const WEEKS_AHEAD = 3

/** Столько пустых недель добавляет «Show more weeks». */
export const WEEKS_MORE = 4

/** Сделанных карточек дня видно вместе с открытыми, пока всего их не больше; остальные - по нажатию. */
export const DAY_LIMIT = 5

/**
 * Ширины дня в пикселях при обычном размере текста (растут с ним, ADR 0024). ROOMY - сколько нужно
 * дню, чтобы карточки читались целиком: тихие дни раскрыты, пока каждому столько хватает.
 * COMPACT_BELOW - уже этого карточки мелкие, FULL_TITLE - шире этого шапка пишет день целиком.
 */
export const DAY_WIDTH = { roomy: 220, compactBelow: 190, fullTitle: 240 } as const

/** Полоска дня и отступы ряда - те же, что в WeekBoard.module.scss. */
export const STRIP_WIDTH = { control: 36, gap: 8 } as const
export const ROW = { gap: 8, padding: 12 } as const

/** Насколько эта неделя должна уйти за край страницы, чтобы появилась кнопка «This week», px. */
export const AWAY_EDGE_PX = 80
