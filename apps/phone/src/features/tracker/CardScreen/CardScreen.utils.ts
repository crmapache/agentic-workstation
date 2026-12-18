import type { TFunction } from 'i18next'

import type { TrackerRepeatWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

/** День недели повтора: 1 - понедельник … 7 - воскресенье, как в окне (ADR 0103). */
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' })

/** Понедельник 5 января 2026 - отсчёт для имени дня недели по номеру. */
const MONDAY = new Date(2026, 0, 5)

const weekdayName = (number: number): string =>
  WEEKDAY.format(new Date(MONDAY.getFullYear(), MONDAY.getMonth(), MONDAY.getDate() + number - 1))

/**
 * Правило повтора словами: «Every day», «Every 2 weeks on Mon, Fri», «Every month after done».
 * Неизвестную единицу (IDE новее) - как есть.
 */
export const repeatText = (t: TFunction, rule: TrackerRepeatWire): string => {
  const base =
    rule.every === 1
      ? t(`tracker.repeat.every.${rule.unit}`, { defaultValue: rule.unit })
      : t(`tracker.repeat.everyN.${rule.unit}`, { count: rule.every, defaultValue: rule.unit })
  const days =
    rule.unit === 'week' && rule.weekdays.length > 0
      ? ` ${t('tracker.repeat.on', { days: rule.weekdays.map(weekdayName).join(', ') })}`
      : ''

  return `${base}${days}${rule.fromDone ? ` ${t('tracker.repeat.fromDone')}` : ''}`
}
