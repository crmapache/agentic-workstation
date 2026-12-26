/**
 * Часы и дни окна. Интерфейс английский - и даты по-английски, а не по языку системы: «Nov
 * 10» рядом с «Today», а не «10 нояб.». Час - по настройке IDE (shared/clock.ts, ADR 0206):
 * каждая функция, которая показывает час, берёт формат явно - его даёт useClockFormat.
 */

import type { ClockFormat } from '@shared/clock'
import { hourText, clockText, minutesClockText } from '@shared/clock'
import { localFormat } from '@shared/local-format'
import { DAY_MS } from '@shared/time-units'

const LOCALE = 'en-US'

const WEEKDAY = localFormat(LOCALE, { weekday: 'short' })
const WEEKDAY_DAY = localFormat(LOCALE, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
})
const MONTH_YEAR = localFormat(LOCALE, { month: 'long', year: 'numeric' })
const MONTH_DAY = localFormat(LOCALE, { month: 'short', day: 'numeric' })
const ORDINAL = new Intl.PluralRules(LOCALE, { type: 'ordinal' })
const ORDINAL_SUFFIX: Record<Intl.LDMLPluralRule, string> = {
  zero: 'th',
  one: 'st',
  two: 'nd',
  few: 'rd',
  many: 'th',
  other: 'th',
}
const WEEKDAY_DATE = localFormat(LOCALE, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

/** Имена дней недели - по датам, а не по моментам: они в UTC и от пояса не зависят. */
const WEEKDAY_NAME = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' })

/** Понедельник, от которого считаются имена дней недели (9 ноября 2026 - понедельник). */
const A_MONDAY = Date.UTC(2026, 10, 9)

/** «2:00 PM» или «14:00» - по формату часов IDE. */
export const clockLabel = (ms: number, format: ClockFormat): string => clockText(ms, format)

/** «Sun 8:00 PM» / «Sun 20:00»: день недели и час - для срока в пределах недели. */
export const weekdayClockLabel = (ms: number, format: ClockFormat): string =>
  `${WEEKDAY.format(ms)} ${clockText(ms, format)}`

/** «Tue, Nov 10». */
export const weekdayDayLabel = (ms: number): string => WEEKDAY_DAY.format(ms)

/** «Nov 21» - день года без дня недели: годовой повтор карточки. */
export const monthDayLabel = (ms: number): string => MONTH_DAY.format(ms)

/** «1st», «22nd», «31st» - число месяца словом: месячный повтор карточки. */
export const ordinalLabel = (value: number): string =>
  `${value}${ORDINAL_SUFFIX[ORDINAL.select(value)]}`

/** «November 2026» - месяц над календарём выбора дня. */
export const monthYearLabel = (ms: number): string => MONTH_YEAR.format(ms)

/** «Thu, Nov 12, 2026» - день целиком, для скринридера в календаре выбора. */
export const fullDayLabel = (ms: number): string => WEEKDAY_DATE.format(ms)

/** Имена дней недели с понедельника: «Mon», «Tue»… */
export const weekdayNames = (): string[] =>
  Array.from({ length: 7 }, (_, index) => WEEKDAY_NAME.format(A_MONDAY + index * DAY_MS))

/** Слова для ближних дней: их даёт окно из i18n, дата - сама. */
export type NearDayWords = { today: string; tomorrow: string; yesterday: string }

/**
 * День словами: «Today», «Tomorrow», «Yesterday», в пределах недели - «Mon», дальше -
 * «Tue, Dec 1». Основа и момента в строке списка, и срока карточки трекера.
 */
export const nearDayLabel = (ms: number, now: number, words: NearDayWords): string => {
  const days = daysBetween(now, ms)

  if (days === 0) return words.today
  if (days === 1) return words.tomorrow
  if (days === -1) return words.yesterday

  return Math.abs(days) < 7 ? WEEKDAY.format(ms) : weekdayDayLabel(ms)
}

/**
 * День заголовком группы в списке: «Today», «Yesterday», дальше - «Wed, Nov 18», в другом году -
 * с годом. Не «Mon», как у момента в строке: над группой день недели без числа не узнать.
 */
export const dayHeadingLabel = (ms: number, now: number, words: NearDayWords): string => {
  if (Math.abs(daysBetween(now, ms)) <= 1) return nearDayLabel(ms, now, words)

  return new Date(ms).getFullYear() === new Date(now).getFullYear()
    ? weekdayDayLabel(ms)
    : fullDayLabel(ms)
}

/**
 * Момент словами для строки списка: «Today 9:00 AM», «Tomorrow 9:00 AM», в пределах недели -
 * «Mon 6:12 PM», дальше - «Tue, Dec 1, 9:00 AM» (дата с запятой внутри - и час через запятую).
 */
export const momentLabel = (
  ms: number,
  now: number,
  words: NearDayWords,
  format: ClockFormat,
): string => {
  const separator = Math.abs(daysBetween(now, ms)) < 7 ? ' ' : ', '

  return `${nearDayLabel(ms, now, words)}${separator}${clockText(ms, format)}`
}

/** Сколько календарных дней от from до to по местным полуночам (сегодня - 0, завтра - 1). */
export const daysBetween = (from: number, to: number): number => {
  const start = new Date(from)
  const end = new Date(to)

  start.setHours(0, 0, 0, 0)
  end.setHours(0, 0, 0, 0)

  return Math.round((end.getTime() - start.getTime()) / DAY_MS)
}

/** Число в две цифры: «09». */
export const pad2 = (value: number): string => String(value).padStart(2, '0')

/** `YYYY-MM-DD` местного дня момента: так день хранят срок, разовый запуск и ключ дня. */
export const isoDay = (ms: number): string => {
  const date = new Date(ms)

  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** Час из минут от полуночи для человека: «8:30 AM» или «08:30»; вне суток - к ближнему краю. */
export const clockOfMinutes = (minutes: number, format: ClockFormat): string =>
  minutesClockText(minutes, format)

/**
 * Промежуток часов из минут от полуночи: «10:00-19:00» или «10:00 AM - 7:00 PM» (у 12-часового
 * формата слитный дефис склеил бы «AM-7»).
 */
export const clockRangeLabel = (from: number, to: number, format: ClockFormat): string =>
  `${clockOfMinutes(from, format)}${format === '24h' ? '-' : ' - '}${clockOfMinutes(to, format)}`

/**
 * Целый час сетки (колонка часов календаря): в 12-часовом - «2 PM», минуты «:00» в узкой колонке
 * ничего не говорят и не влезают («11:00 AM»); в 24-часовом - «14:00», как в остальном окне.
 */
export const gridHourLabel = (hour: number, format: ClockFormat): string =>
  format === '12h' ? hourText(hour, format) : minutesClockText(hour * 60, format)

/**
 * «08:30» из минут от полуночи - для хранения (срок карточки, час расписания), не для показа: данные
 * всегда 24-часовые. Вне суток - к ближнему краю, а не «24:00».
 */
export const hhmmOfMinutes = (minutes: number): string => {
  const safe = Math.min(Math.max(Math.round(minutes), 0), 24 * 60 - 1)

  return `${pad2(Math.floor(safe / 60))}:${pad2(safe % 60)}`
}

/**
 * Сколько уже ждём - «0:42», «12:05», «1:02:03». Показание прибора, а не слова: строка, которая
 * на десятой и на девяностой секунде читается одинаково, неотличима от зависшей.
 */
export const waitClock = (ms: number): string => {
  const total = Math.floor(Math.max(0, ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60

  return hours > 0 ? `${hours}:${pad2(minutes)}:${pad2(seconds)}` : `${minutes}:${pad2(seconds)}`
}
