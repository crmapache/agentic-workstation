import { it, expect, describe } from 'vitest'

import { parseCalendarAnswer } from './calendar-ai-parse'
import type { ZoneHints } from './calendar-page-zone'

/** Спросили 23-30 ноября 2026 (UTC, для простоты). */
const ASKED = { from: Date.UTC(2026, 10, 23), to: Date.UTC(2026, 10, 30) }

/** Пояс - со страницы; прошлый и пояс компьютера другие, чтобы их было видно. */
const ZONES: ZoneHints = { fixed: null, known: null, machine: 'Asia/Tokyo' }

const event = (patch: Record<string, unknown> = {}) => ({
  title: 'Client call',
  start: '2026-11-24T09:00',
  end: '2026-11-24T10:00',
  all_day: false,
  status: 'confirmed',
  show_as: 'busy',
  my_response: 'accepted',
  join_url: 'https://teams.microsoft.com/l/meetup-join/x',
  location: null,
  organizer: 'Ana',
  ...patch,
})

const answer = (patch: Record<string, unknown> = {}) => ({
  status: 'ok',
  time_zone: 'America/Costa_Rica',
  covered_from: '2026-11-23',
  covered_to: '2026-11-27',
  note: '',
  events: [event()],
  ...patch,
})

describe('AI calendar answer', () => {
  it('turns page wall time in the page zone into UTC and keeps the covered days', () => {
    const result = parseCalendarAnswer(answer(), 'work', ASKED, ZONES)

    expect(result.ok && result.events[0]).toMatchObject({
      start: Date.UTC(2026, 10, 24, 15),
      end: Date.UTC(2026, 10, 24, 16),
      response: 'accepted',
      busy: 'busy',
      joinUrl: 'https://teams.microsoft.com/l/meetup-join/x',
      format: 'call',
      sourceId: 'work',
    })
    // 23 ноября 00:00 в Коста-Рике - 06:00 UTC; конец - полночь после 27-го.
    expect(result.ok && result.covered).toEqual({
      from: Date.UTC(2026, 10, 23, 6),
      to: Date.UTC(2026, 10, 28, 6),
    })
  })

  it('call or in person: a join link wins, then what AI saw, then the place', () => {
    const formats = (events: Record<string, unknown>[]) => {
      const result = parseCalendarAnswer(answer({ events }), 'work', ASKED, ZONES)

      return result.ok ? result.events.map((one) => [one.title, one.format]) : []
    }

    expect(
      formats([
        event({ title: 'Hybrid', format: 'in_person', location: 'Room 4' }),
        event({ title: 'Office', join_url: null, format: 'in_person' }),
        event({ title: 'Phone', join_url: null, format: 'call' }),
        event({ title: 'Lobby', join_url: null, format: 'unknown', location: 'Main lobby' }),
        event({ title: 'Lunch', join_url: null, format: 'nonsense' }),
      ]),
    ).toEqual([
      ['Hybrid', 'call'],
      ['Office', 'in-person'],
      ['Phone', 'call'],
      ['Lobby', 'in-person'],
      ['Lunch', 'unknown'],
    ])
  })

  it('takes people and links, drops non-https ones and keeps an event with broken extras', () => {
    const result = parseCalendarAnswer(
      answer({
        events: [
          event({
            organizer_email: 'ana@example.com',
            organizer_url: 'https://teams.microsoft.com/l/chat/0/0?users=ana@example.com',
            attendees: [
              { name: 'Bo', email: 'bo@example.com', url: null },
              { name: '', email: 'not an email', url: 'javascript:alert(1)' },
            ],
            event_url: 'https://outlook.office.com/calendar/item/AAA',
            location_url: 'http://insecure.example.com/room',
            links: [
              { label: 'Agenda', url: 'https://example.com/agenda' },
              { label: 'Join', url: 'https://teams.microsoft.com/l/meetup-join/x' },
            ],
          }),
          event({
            title: 'Second',
            start: '2026-11-25T09:00',
            end: '2026-11-25T10:00',
            links: 'oops',
          }),
        ],
      }),
      'work',
      ASKED,
      ZONES,
    )
    const [first, second] = result.ok ? result.events : []

    expect(first).toMatchObject({
      organizer: {
        name: 'Ana',
        email: 'ana@example.com',
        url: 'https://teams.microsoft.com/l/chat/0/0?users=ana@example.com',
      },
      attendees: [{ name: 'Bo', email: 'bo@example.com', url: null }],
      link: 'https://outlook.office.com/calendar/item/AAA',
      locationUrl: null,
      // Ссылка на звонок - своя кнопка Join, в прочих ссылках её нет.
      links: [{ label: 'Agenda', url: 'https://example.com/agenda' }],
    })
    expect(second).toMatchObject({ title: 'Second', links: [], attendees: [] })
  })

  it('reads the clock in the zone the page shows, then in the one it was read in before', () => {
    const start = (time_zone: string | null, zones: Partial<ZoneHints>) => {
      const result = parseCalendarAnswer(answer({ time_zone }), 'work', ASKED, {
        ...ZONES,
        ...zones,
      })

      return result.ok ? [result.zone, result.events[0]?.start] : result.failure
    }
    const costaRica = Date.UTC(2026, 10, 24, 15)

    // Компьютер уже в Токио, а страница пишет только смещение или не пишет ничего.
    expect(start('GMT-06', { known: 'America/Costa_Rica' })).toEqual([
      'America/Costa_Rica',
      costaRica,
    ])
    expect(start(null, { known: 'America/Costa_Rica' })).toEqual(['America/Costa_Rica', costaRica])
    expect(start('GMT-06', {})).toEqual(['-06:00', costaRica])
    expect(start(null, {})).toEqual(['Asia/Tokyo', Date.UTC(2026, 10, 24, 0)])
  })

  it('covers the whole last day when the clock changes on it', () => {
    const asked = { from: Date.UTC(2026, 9, 20), to: Date.UTC(2026, 10, 1) }
    const result = parseCalendarAnswer(
      answer({
        time_zone: 'Europe/Madrid',
        covered_from: '2026-10-21',
        covered_to: '2026-10-25',
        events: [],
      }),
      'work',
      asked,
      ZONES,
    )

    // 25 октября в Мадриде - 25 часов: полночь после него - уже по зимнему времени.
    expect(result.ok && result.covered.to).toBe(Date.UTC(2026, 9, 25, 23))
  })

  it('keeps the covered window inside what was asked', () => {
    const result = parseCalendarAnswer(
      answer({ covered_from: '2026-11-01', covered_to: '2026-12-31' }),
      'work',
      ASKED,
      ZONES,
    )

    expect(result.ok && result.covered).toEqual(ASKED)
  })

  it('gives a stable uid to the same meeting between syncs', () => {
    const a = parseCalendarAnswer(answer(), 'work', ASKED, ZONES)
    const b = parseCalendarAnswer(
      answer({ events: [event({ title: ' client  CALL ' })] }),
      'work',
      ASKED,
      ZONES,
    )

    expect(a.ok && b.ok && a.events[0]?.uid === b.events[0]?.uid).toBe(true)
  })

  it('reads all-day events by dates and maps out of office and not responded', () => {
    const result = parseCalendarAnswer(
      answer({
        events: [
          event({
            all_day: true,
            start: '2026-11-26',
            end: '2026-11-27',
            show_as: 'out_of_office',
          }),
          event({ title: 'Sync', my_response: 'not_responded', join_url: 'javascript:alert(1)' }),
        ],
      }),
      'work',
      ASKED,
      ZONES,
    )

    expect(
      result.ok && result.events.map((one) => [one.allDay, one.busy, one.response, one.joinUrl]),
    ).toEqual([
      [
        { from: '2026-11-26', to: '2026-11-27' },
        'away',
        'accepted',
        'https://teams.microsoft.com/l/meetup-join/x',
      ],
      [null, 'busy', 'pending', null],
    ])
  })

  it('answers sign-in and failures by code', () => {
    expect(parseCalendarAnswer(answer({ status: 'login_required' }), 'w', ASKED, ZONES)).toEqual({
      ok: false,
      failure: 'login-required',
    })
    expect(parseCalendarAnswer(answer({ status: 'sign_in_failed' }), 'w', ASKED, ZONES)).toEqual({
      ok: false,
      failure: 'sign-in-failed',
    })
    expect(parseCalendarAnswer(answer({ time_zone: 'My office time' }), 'w', ASKED, ZONES)).toEqual(
      {
        ok: false,
        failure: 'ai-invalid',
      },
    )
    expect(parseCalendarAnswer({ nonsense: true }, 'w', ASKED, ZONES)).toEqual({
      ok: false,
      failure: 'ai-invalid',
    })
  })

  it('drops a few bad events but refuses an answer that is mostly garbage', () => {
    const fewBad = parseCalendarAnswer(
      answer({
        events: [
          event(),
          event({ title: 'B', start: '2026-11-25T11:00', end: '2026-11-25T12:00' }),
          event({ title: 'C', start: '2026-11-25T13:00', end: '2026-11-25T14:00' }),
          event({ title: 'D', start: '2026-11-26T09:00', end: '2026-11-26T10:00' }),
          event({ start: 'tomorrow' }),
        ],
      }),
      'w',
      ASKED,
      ZONES,
    )
    const mostlyBad = parseCalendarAnswer(
      answer({ events: [event(), event({ start: 'x' }), event({ end: '2026-11-24T08:00' })] }),
      'w',
      ASKED,
      ZONES,
    )

    expect(fewBad.ok && fewBad.events).toHaveLength(4)
    expect(mostlyBad).toEqual({ ok: false, failure: 'ai-invalid' })
  })
})
