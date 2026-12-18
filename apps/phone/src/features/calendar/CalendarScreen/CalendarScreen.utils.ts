import type { TFunction } from 'i18next'

import type {
  CalendarWire,
  ClockFormatWire,
  CalendarMeetingWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import type { SyncSummary } from '../calendar.types'
import { clockOf } from '../../../lib/clock.utils'
import { isoDayOf, monthDayText } from '../../../lib/days.utils'

/** Цвет главного календаря встречи - номер токена `--color-calendar-N`; нет источника - 0. */
export const colorOf = (data: CalendarWire, meeting: CalendarMeetingWire): number =>
  data.sources.find((source) => source.id === meeting.sourceIds[0])?.color ?? 0

/**
 * Строка под заголовком: идёт чтение, когда прочитан самый давний календарь (он и говорит, насколько
 * свежо всё на экране) и сколько не прочиталось. Сегодня - только часом, раньше - с датой.
 */
export const syncLineOf = (
  t: TFunction,
  summary: SyncSummary,
  clock: ClockFormatWire,
  now: number,
): string => {
  if (summary.reading) return t('calendar.syncing')

  const synced =
    summary.oldestOk === null
      ? t('calendar.neverSynced')
      : t('calendar.synced', {
          when:
            isoDayOf(summary.oldestOk) === isoDayOf(now)
              ? clockOf(summary.oldestOk, clock)
              : `${monthDayText(isoDayOf(summary.oldestOk))}, ${clockOf(summary.oldestOk, clock)}`,
        })

  return summary.failed > 0
    ? `${synced} · ${t('calendar.failed', { count: summary.failed })}`
    : synced
}
