import type { CalendarEvent } from '@shared/calendar'
import type { CalendarMeeting, CalendarOverlap } from '@shared/calendar-overlaps'
import { meetingWith } from '@shared/calendar-overlaps'
import { MINUTE_MS } from '@shared/time-units'

/** Встреча по ссылке и накладывается ли она на другую. */
export type FoundMeeting = { meeting: CalendarMeeting; clashing: boolean }

/** Встречи и накладки периода - теми же правилами, что сетка окна. */
type MeetingsIn = (
  from: number,
  to: number,
) => { meetings: CalendarMeeting[]; overlaps: CalendarOverlap[] }

/**
 * Встреча по ключу события (ссылка в чате, ADR 0258); событие удалили или перенесли под другим
 * ключом - null. Ключ дубля ведёт на ту же встречу, что на сетке, а событие спрятанного календаря
 * находится тоже: на него человек указал сам.
 */
export const findMeeting = (
  events: readonly CalendarEvent[],
  key: string,
  meetingsIn: MeetingsIn,
): FoundMeeting | null => {
  const event = events.find((one) => one.key === key)

  if (!event) return null

  // Дубль начинается и кончается в пределах минуты от события.
  const { meetings, overlaps } = meetingsIn(event.start - MINUTE_MS, event.end + MINUTE_MS)
  const meeting = meetingWith(meetings, event) ?? { key, event, sourceIds: [event.sourceId] }

  return {
    meeting,
    clashing: overlaps.some(({ a, b }) => a === meeting.key || b === meeting.key),
  }
}
