import { HOUR_MS } from '@shared/time-units'

/** Часы суток слева от сетки и линии под ними. */
export const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

/** Полдень первого дня периода: смещение пояса на нём верно и в день перевода стрелок. */
export const PERIOD_NOON_MS = 12 * HOUR_MS
