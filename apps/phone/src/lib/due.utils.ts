import type { TFunction } from 'i18next'

import type {
  TrackerDueWire,
  ClockFormatWire,
  TrackerChecksWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

import { clockOf } from './clock.utils'
import { midnightOf, daysBetween, weekdayText, monthDayText } from './days.utils'

/** Ближе недели срок пишется днём недели: «Mon», дальше - датой «Dec 25». */
const WEEK_AHEAD = 7

/**
 * Срок задачи словами по часам телефона, как метка срока на карточке окна: «Today», «Tomorrow»,
 * «Yesterday», день недели в пределах недели вперёд, иначе дата; со временем - и час в формате
 * IDE. Срок без пояса - местный там, где смотрят.
 */
export const dueText = (
  t: TFunction,
  due: TrackerDueWire,
  today: string,
  clock: ClockFormatWire,
): string => {
  const days = daysBetween(today, due.date)
  const day =
    days === 0
      ? t('due.today')
      : days === 1
        ? t('due.tomorrow')
        : days === -1
          ? t('due.yesterday')
          : days > 1 && days < WEEK_AHEAD
            ? weekdayText(due.date)
            : monthDayText(due.date)

  if (!due.time) return day

  const [hours = 0, minutes = 0] = due.time.split(':').map(Number)

  return `${day} ${clockOf(midnightOf(due.date) + (hours * 60 + minutes) * 60_000, clock)}`
}

/** Тон срока, как в окне: просрочено - красный, сегодня - акцент, у сделанной - без тона. */
export const dueToneOf = (due: TrackerDueWire, today: string, done: boolean): BadgeTone => {
  if (done) return 'neutral'

  const days = daysBetween(today, due.date)

  return days < 0 ? 'danger' : days === 0 ? 'accent' : 'neutral'
}

/**
 * Тон открытого пункта лога (ADR 0237) по сроку его проверки - как у срока карточки, но и у
 * сделанной карточки: пункт ещё открыт. Без срока - тон справки, как метка «Open» в окне.
 */
export const checkToneOf = (due: TrackerDueWire | null, today: string): BadgeTone =>
  due ? dueToneOf(due, today, false) : 'info'

/**
 * Открытые пункты карточки меткой, как на плитке окна: «2 · Today» - сколько и ближайший срок
 * проверки; ни у одного нет срока - только число.
 */
export const checksText = (
  t: TFunction,
  checks: TrackerChecksWire,
  today: string,
  clock: ClockFormatWire,
): string =>
  checks.next ? `${checks.open} · ${dueText(t, checks.next, today, clock)}` : String(checks.open)

/** Тон приоритета как в Todoist: P1 - красный, P2 - жёлтый, P3 - мятный, P4 - не показывается. */
export const priorityToneOf = (priority: number): BadgeTone | null =>
  priority === 1 ? 'danger' : priority === 2 ? 'warning' : priority === 3 ? 'info' : null
