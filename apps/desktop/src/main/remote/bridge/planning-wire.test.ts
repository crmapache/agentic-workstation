import { it, expect, describe } from 'vitest'

import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import { HOUR, cardOf, FRIDAY, eventOf, calendarStateOf } from '../__fixtures__/fake-planning'
import { fitCalendar, calendarWire, GUESTS_WHEN_TIGHT } from './calendar-wire'
import { sizeOf } from './fit'
import { cardWire, fitTasks, cardSummary } from './tracker-wire'

const guests = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `Guest number ${index}`,
    email: `guest${index}@example.com`,
    url: 'https://chat.example/guest',
  }))

describe('календарь в кадр', () => {
  it('гостей много - остаются первые, встречи все, cut нет; ссылка на чат гостя не едет', () => {
    const meetings = [0, 1, 2].map((index) => ({
      key: `m${index}`,
      sourceIds: ['work'],
      event: eventOf({ key: `m${index}`, start: FRIDAY + index * HOUR, attendees: guests(50) }),
    }))
    const wire = calendarWire({ state: calendarStateOf(), meetings, overlaps: [], clock: '12h' })
    const budget = sizeOf(wire) - 100
    const fitted = fitCalendar(wire, budget)

    expect(fitted?.cut).toBe(false)
    expect(fitted?.meetings.map((meeting) => meeting.attendees.length)).toEqual([
      GUESTS_WHEN_TIGHT,
      GUESTS_WHEN_TIGHT,
      GUESTS_WHEN_TIGHT,
    ])
    expect(JSON.stringify(fitted)).not.toContain('chat.example')
  })
})

describe('задачи и карточка', () => {
  it('задачи не влезли - уходят с начала порядка, хвост отпадает, cut', () => {
    const tasks: TrackerTaskWire[] = Array.from({ length: 40 }, (_, index) => ({
      ...cardSummary(cardOf({ id: `t${index}`, title: 'x'.repeat(500) })),
      projectKey: `p-${'A'.repeat(22)}`,
      place: { project: 'Main', flow: 'Week', group: 'Fri' },
    }))
    const fitted = fitTasks(tasks, '12h', 5_000)

    expect(fitted.cut).toBe(true)
    expect(fitted.tasks.length).toBeGreaterThan(0)
    expect(fitted.tasks.map((task) => task.id)).toEqual(
      tasks.slice(0, fitted.tasks.length).map((task) => task.id),
    )
    expect(sizeOf(fitted)).toBeLessThanOrEqual(5_000)
  })

  it('сценарий карточки: нет - null, есть - имя, пропал с полок - имя null', () => {
    const place = { project: 'Main', flow: 'Week', group: 'Fri' }
    const card = cardOf({ id: 'c' })

    expect(cardWire(card, place, undefined, '12h').scenario).toBeNull()
    expect(cardWire(card, place, 'Fix bug', '12h').scenario).toEqual({ name: 'Fix bug' })
    expect(cardWire(card, place, null, '12h').scenario).toEqual({ name: null })
  })
})
