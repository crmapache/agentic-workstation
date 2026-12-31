import type { CalendarEvent, CalendarSource } from '@shared/calendar'
import type { CalendarMeeting, CalendarOverlap } from '@shared/calendar-overlaps'
import { meetingWith, normalTitle } from '@shared/calendar-overlaps'
import type { MeetingSpot } from '@shared/meeting-link'
import { MINUTE_MS } from '@shared/time-units'

import type { SyncWindow } from './calendar-window'
import { touches } from './calendar-window'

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

/** Она же для ссылки в чате окна (ADR 0317): подпись, день и видна ли на сетке. */
export const meetingSpotOf = (
  { meeting: { key, event, sourceIds } }: FoundMeeting,
  sources: readonly Pick<CalendarSource, 'id' | 'visible'>[],
): MeetingSpot => ({
  key,
  title: event.title,
  start: event.start,
  allDay: event.allDay?.from ?? null,
  isVisible: sources.some(({ id, visible }) => visible && sourceIds.includes(id)),
})

/**
 * Когда ещё в тех же календарях стоит встреча с таким названием: по этим началам видно, что она
 * регулярная.
 */
export const repeatsIn =
  (bySource: Readonly<Record<string, readonly CalendarEvent[]>>, window: SyncWindow) =>
  ({ event, sourceIds }: CalendarMeeting): number[] =>
    sourceIds
      .flatMap((id) => bySource[id] ?? [])
      .filter(
        (one) =>
          normalTitle(one.title) === normalTitle(event.title) &&
          Math.abs(one.start - event.start) >= MINUTE_MS &&
          touches(window, one.start, one.end),
      )
      .map((one) => one.start)
      .sort((a, b) => a - b)
