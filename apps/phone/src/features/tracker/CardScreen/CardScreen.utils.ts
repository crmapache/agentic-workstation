import type { TFunction } from 'i18next'

import type {
  ClockFormatWire,
  TrackerRepeatWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import type { ProviderCaps } from '@agentic-workstation/remote-protocol/wire-types'

import { clockOf } from '../../../lib/clock.utils'
import { isoDayOf, daysBetween, weekdayText, monthDayText } from '../../../lib/days.utils'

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

/** Ближе недели момент комментария пишется днём недели, дальше - датой. */
const WEEK = 7

/**
 * Кто написал комментарий или решил пункт (ADR 0236): человек - «You», ИИ - провайдер именем,
 * каким его зовёт IDE в списке машины (провайдера IDE не знает или не назвала - «AI»), и откуда
 * агент, как в окне: «Claude Code · Daily summary» (ADR 0237).
 */
export const commentAuthor = (
  t: TFunction,
  author: string,
  via: string | null | undefined,
  providers: readonly ProviderCaps[],
): string => {
  if (author === 'person') return t('tracker.comments.you')

  const name =
    providers.find((provider) => provider.id === author)?.label ?? t('tracker.comments.ai')

  return via ? `${name} · ${via}` : name
}

/**
 * Когда написан комментарий, как в логе окна: «Today 2:05 PM», «Yesterday 9:00 AM», в пределах
 * недели - «Mon 6:12 PM», дальше - «Dec 1, 9:00 AM». Час - в формате IDE, день - по часам
 * телефона; момент чуть впереди телефона (часы IDE спешат) - всё равно сегодня.
 */
export const commentTime = (
  t: TFunction,
  at: number,
  today: string,
  clock: ClockFormatWire,
): string => {
  const day = isoDayOf(at)
  const ago = Math.max(0, daysBetween(day, today))
  const word =
    ago === 0
      ? t('due.today')
      : ago === 1
        ? t('due.yesterday')
        : ago < WEEK
          ? weekdayText(day)
          : monthDayText(day)

  return `${word}${ago < WEEK ? ' ' : ', '}${clockOf(at, clock)}`
}
