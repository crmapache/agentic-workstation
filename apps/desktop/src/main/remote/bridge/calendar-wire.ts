import type { EventPerson, CalendarState } from '@shared/calendar'
import type { CalendarMeeting, CalendarOverlap } from '@shared/calendar-overlaps'
import type { ClockFormat } from '@shared/clock'
import { workSpansIn } from '@shared/work-time'

import type {
  CalendarWire,
  CalendarPersonWire,
  CalendarMeetingWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import type { Redact } from './fit'
import { asIs, sizeOf, fitValue, redactStrings } from './fit'
import { READ_BUDGET } from './reads-fit'

/**
 * Календарь телефону (ADR 0232) - то, что видно на сетке окна: видимые источники, встречи с
 * дублями вместе и накладки с отметкой «видел». Полной ссылки ICS, адреса страницы ИИ-источника и
 * его указаний здесь нет: это настройки источника, а не встречи.
 */

/** Сколько гостей у встречи остаётся, когда календарь не влез в кадр: карточке хватит начала. */
export const GUESTS_WHEN_TIGHT = 10

export type CalendarInput = {
  state: CalendarState
  meetings: readonly CalendarMeeting[]
  overlaps: readonly CalendarOverlap[]
  clock: ClockFormat
  /** Период, который спросил телефон, мс. */
  from: number
  to: number
}

const personWire = (person: EventPerson): CalendarPersonWire => ({
  name: person.name,
  email: person.email,
})

const meetingWire = ({ key, event, sourceIds }: CalendarMeeting): CalendarMeetingWire => ({
  key,
  sourceIds: [...sourceIds],
  title: event.title,
  start: event.start,
  end: event.end,
  allDay: event.allDay ? { ...event.allDay } : null,
  status: event.status,
  busy: event.busy,
  response: event.response,
  format: event.format,
  joinUrl: event.joinUrl,
  location: event.location,
  locationUrl: event.locationUrl,
  organizer: event.organizer ? personWire(event.organizer) : null,
  attendees: event.attendees.map(personWire),
  link: event.link,
  links: event.links.map((one) => ({ label: one.label, url: one.url })),
})

/** Календарь периода целиком, как он есть; в кадр его подгоняет fitCalendar. */
export const calendarWire = ({
  state,
  meetings,
  overlaps,
  clock,
  from,
  to,
}: CalendarInput): CalendarWire => {
  const seen = new Set(state.seenOverlaps)

  return {
    sources: state.sources
      .filter((source) => source.visible)
      .map((source) => ({
        id: source.id,
        name: source.name,
        color: source.color,
        kind: source.kind,
        phase: source.sync.phase,
        lastOkAt: source.sync.lastOkAt,
        failure: source.sync.failure,
      })),
    meetings: meetings.map(meetingWire),
    overlaps: overlaps.map((overlap) => ({ ...overlap, seen: seen.has(overlap.key) })),
    clock,
    workHours: { ...state.settings.workHours },
    workDays: [...state.settings.workDays],
    ...(state.settings.workZone !== null && { workSpans: workSpansIn(state.settings, from, to) }),
    cut: false,
  }
}

const withGuests = (wire: CalendarWire, most: number): CalendarWire => ({
  ...wire,
  meetings: wire.meetings.map((meeting) => ({
    ...meeting,
    attendees: meeting.attendees.slice(0, most),
  })),
})

/**
 * Ранние встречи, сколько влезает: телефон смотрит период с начала, а поздние он попросит
 * следующей неделей. Накладки - только между оставшимися.
 */
const earlyMeetings = (wire: CalendarWire, budget: number): CalendarWire => {
  let used = sizeOf({ ...wire, meetings: [], overlaps: [], cut: true })
  let count = 0

  for (const meeting of wire.meetings) {
    const size = sizeOf(meeting) + 1

    if (used + size > budget) break

    used += size
    count += 1
  }

  const meetings = wire.meetings.slice(0, count)
  const kept = new Set(meetings.map((meeting) => meeting.key))
  const overlaps = wire.overlaps.filter((one) => kept.has(one.a) && kept.has(one.b))
  const room = budget - sizeOf({ ...wire, meetings, overlaps: [], cut: true })
  let overlapsUsed = 0

  return {
    ...wire,
    meetings,
    overlaps: overlaps.filter((overlap) => {
      overlapsUsed += sizeOf(overlap) + 1

      return overlapsUsed <= room
    }),
    cut: true,
  }
}

/**
 * Календарь в кадр: целиком, иначе с первыми гостями встреч, без гостей, потом без поздних
 * встреч (cut). Длинные строки (название в абзац) режет последний шаг, как у других чтений.
 */
export const fitCalendar = (
  wire: CalendarWire,
  budget: number = READ_BUDGET,
  redact: Redact = asIs,
): CalendarWire | null => {
  const clean = redactStrings(wire, redact) as CalendarWire

  for (const step of [clean, withGuests(clean, GUESTS_WHEN_TIGHT), withGuests(clean, 0)]) {
    if (sizeOf(step) <= budget) return step
  }

  return fitValue(earlyMeetings(withGuests(clean, 0), budget), budget)
}
