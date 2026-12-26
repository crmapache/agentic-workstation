import { it, expect, describe } from 'vitest'

import type {
  CalendarSourceWire,
  CalendarMeetingWire,
  CalendarOverlapWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import { midnightOf } from '../../lib/days.utils'
import {
  dotsOn,
  isPast,
  workOn,
  allDayOn,
  blocksOn,
  statusTagOf,
  clashPartners,
  syncSummaryOf,
  scrollMinuteOf,
} from './calendar.utils'

const DAY = '2026-12-18'

const at = (hhmm: string, day = DAY) => {
  const [hours = 0, minutes = 0] = hhmm.split(':').map(Number)

  return midnightOf(day) + (hours * 60 + minutes) * 60_000
}

const meeting = (
  key: string,
  from: string,
  to: string,
  extra: Partial<CalendarMeetingWire> = {},
): CalendarMeetingWire => ({
  key,
  sourceIds: ['s1'],
  title: key,
  start: at(from),
  end: at(to),
  allDay: null,
  status: 'confirmed',
  busy: 'busy',
  response: 'accepted',
  format: 'call',
  joinUrl: null,
  location: null,
  locationUrl: null,
  organizer: null,
  attendees: [],
  link: null,
  links: [],
  ...extra,
})

const overlap = (a: string, b: string, extra: Partial<CalendarOverlapWire> = {}) => ({
  key: `${a}|${b}`,
  a,
  b,
  start: 0,
  end: 0,
  soft: false,
  seen: false,
  ...extra,
})

const source = (id: string, color: number, extra: Partial<CalendarSourceWire> = {}) => ({
  id,
  name: id,
  color,
  kind: 'google',
  phase: 'idle',
  lastOkAt: null,
  failure: null,
  ...extra,
})

describe('сетка дня телефона', () => {
  it('пересекающиеся встречи делят ширину, накладку горит только непросмотренная', () => {
    const meetings = [
      meeting('a', '09:00', '10:00'),
      meeting('b', '09:30', '10:30'),
      meeting('c', '11:00', '11:30'),
      meeting('d', '11:15', '12:00'),
    ]
    const blocks = blocksOn(meetings, [overlap('a', 'b'), overlap('c', 'd', { seen: true })], DAY)

    expect(blocks.map(({ meeting: one, column, columns }) => [one.key, column, columns])).toEqual([
      ['a', 0, 2],
      ['b', 1, 2],
      ['c', 0, 2],
      ['d', 1, 2],
    ])
    expect(blocks.filter((block) => block.clashing).map((block) => block.meeting.key)).toEqual([
      'a',
      'b',
    ])
  })

  it('встреча через полночь обрезана сутками, пятиминутка - не ниже минимума', () => {
    const night = meeting('n', '23:00', '23:59', { end: at('01:00', '2026-12-19') })
    const short = meeting('s', '12:00', '12:05')
    const [first, second] = blocksOn([night, short], [], DAY)

    expect(first?.startMinute).toBe(12 * 60)
    expect(first?.endMinute).toBe(12 * 60 + 20)
    expect(second?.endMinute).toBe(24 * 60)
    expect(blocksOn([night], [], '2026-12-19')[0]?.startMinute).toBe(0)
  })

  it('весь день - датами: последний день не включён; прошедшее - по датам', () => {
    const christmas = meeting('x', '00:00', '00:00', {
      allDay: { from: '2026-12-25', to: '2026-12-26' },
    })

    expect(allDayOn([christmas], '2026-12-25')).toHaveLength(1)
    expect(allDayOn([christmas], '2026-12-26')).toHaveLength(0)
    expect(isPast(christmas, at('12:00', '2026-12-26'), '2026-12-26')).toBe(true)
    expect(isPast(christmas, at('12:00', '2026-12-25'), '2026-12-25')).toBe(false)
  })

  it('метка словом: отменена, отклонена, под вопросом', () => {
    expect(statusTagOf(meeting('a', '9:00', '10:00', { status: 'cancelled' }))).toBe('cancelled')
    expect(statusTagOf(meeting('a', '9:00', '10:00', { response: 'declined' }))).toBe('declined')
    expect(statusTagOf(meeting('a', '9:00', '10:00', { response: 'tentative' }))).toBe('tentative')
    expect(statusTagOf(meeting('a', '9:00', '10:00'))).toBe(null)
  })

  it('с кем накладка - обе стороны пары, и просмотренная тоже', () => {
    const a = meeting('a', '09:00', '10:00')
    const b = meeting('b', '09:30', '10:30')

    expect(clashPartners(b, [a, b], [overlap('a', 'b', { seen: true })])[0]?.other).toBe(a)
  })

  it('точки дня - цвета календарей по порядку без повторов, не больше трёх', () => {
    const sources = [source('s1', 2), source('s2', 4), source('s3', 1), source('s4', 5)]
    const meetings = ['s1', 's1', 's2', 's3', 's4'].map((id, index) =>
      meeting(`m${index}`, `0${index + 1}:00`, `0${index + 1}:30`, { sourceIds: [id] }),
    )

    expect(dotsOn(meetings, sources, DAY)).toEqual([2, 4, 1])
  })

  it('строка синка - по самому давнему прочитанному; чтение и сбои видны', () => {
    const summary = syncSummaryOf([
      source('a', 0, { lastOkAt: 200 }),
      source('b', 1, { lastOkAt: 100, failure: 'network' }),
      source('c', 2, { phase: 'running' }),
    ])

    expect(summary).toEqual({ reading: true, failed: 1, oldestOk: 100 })
    expect(syncSummaryOf([source('a', 0)]).oldestOk).toBe(null)
  })

  it('сетка открывается сегодня - за час до «сейчас», в другой день - за час до начала дня', () => {
    const early = meeting('a', '07:30', '08:00', {
      start: at('07:30', '2026-12-21'),
      end: at('08:00', '2026-12-21'),
    })
    const blocks = blocksOn([early], [], '2026-12-21')

    expect(scrollMinuteOf(DAY, [], 9 * 60, at('08:40'), DAY)).toBe(7 * 60 + 40)
    expect(scrollMinuteOf('2026-12-21', blocks, 9 * 60, at('08:40'), DAY)).toBe(6 * 60 + 30)
    expect(scrollMinuteOf('2026-12-22', [], 9 * 60, at('08:40'), DAY)).toBe(8 * 60)
  })
})

describe('рабочее время дня', () => {
  const hours = { workDays: [5], workHours: { from: 540, to: 1080 } }

  it('без своего пояса - по дням недели', () => {
    expect(workOn(hours, DAY)).toEqual([{ from: 540, to: 1080 }])
    expect(workOn(hours, '2026-12-19')).toEqual([])
  })

  it('со своим поясом - отрезками от IDE, разрезанными местной полуночью', () => {
    const workSpans = [{ from: at('16:00'), to: at('01:00', '2026-12-19') }]

    expect(workOn({ ...hours, workSpans }, DAY)).toEqual([{ from: 960, to: 1440 }])
    expect(workOn({ ...hours, workSpans }, '2026-12-19')).toEqual([{ from: 0, to: 60 }])
  })
})
