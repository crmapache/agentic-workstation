import type { HolidayOverride } from './holiday.types'

/** 24 декабря - вечер, с которого панель наряжается. */
export const HOLIDAY_FROM = { month: 12, day: 24 }

/** 3 января - последний наряженный день включительно. */
export const HOLIDAY_TO = { month: 1, day: 3 }

/** Запас после полуночи: таймер на границе суток читает уже новый день. */
export const DAY_SLACK_MS = 1000

/** Порядок переключателя для просмотра в dev: по кругу. */
export const HOLIDAY_OVERRIDES: readonly HolidayOverride[] = ['auto', 'on', 'off']

/** Сколько лампочек в гирлянде: на панель шире любого монитора, лишние обрежет полоса. */
export const GARLAND_BULBS = 24

/** Сколько снежинок над лентой. */
export const SNOW_FLAKES = 12
