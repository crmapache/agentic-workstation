import { it, expect, describe } from 'vitest'

import type { TrackerDue } from './tracker'
import type { TrackerSubtask } from './tracker-subtasks'
import { cardDay, dueAhead, daysMovedTo, nextSubtask, subtasksHold } from './tracker-subtasks'

const on = (day: number, time: string | null = null): TrackerDue => ({
  date: `2026-12-${day}`,
  time,
})
const step = (id: string, fields: Partial<TrackerSubtask> = {}): TrackerSubtask => ({
  id,
  text: id,
  done: false,
  due: null,
  waits: '',
  ...fields,
})
const card = (due: TrackerDue | null, subtasks: TrackerSubtask[], done = false) => ({
  done,
  due,
  subtasks,
})

describe('день карточки (ADR 0296)', () => {
  it('без подзадач - её срок', () => {
    expect(cardDay(card(on(28, '09:00'), []))).toEqual(on(28, '09:00'))
    expect(cardDay(card(null, []))).toBeNull()
  })

  it('ближайший день неотмеченных; галочка ведёт к следующему, снятая возвращает', () => {
    const steps = [step('send', { due: on(28) }), step('merge', { due: on(30), waits: 'Nathan' })]
    const next = steps.map((one) => (one.id === 'send' ? { ...one, done: true } : one))

    expect(cardDay(card(on(31), steps))).toEqual(on(28))
    expect(cardDay(card(on(31), next))).toEqual(on(30))
  })

  it('подзадача без своего дня берёт срок карточки: дела на сегодня не уезжают за ожиданием', () => {
    const steps = [step('fix'), step('check', { due: on(30), waits: 'Nathan' })]

    expect(cardDay(card(on(28), steps))).toEqual(on(28))
    // Срока нет - день даёт только та, у которой он есть.
    expect(cardDay(card(null, steps))).toEqual(on(30))
  })

  it('дней у неотмеченных не осталось или карточка сделана - позднее из срока и дней: назад не прыгает', () => {
    const done = [step('a', { done: true, due: on(30) })]

    expect(cardDay(card(on(28), done))).toEqual(on(30))
    expect(cardDay(card(on(31), done, true))).toEqual(on(31))
    expect(cardDay(card(null, [...done, step('b')]))).toEqual(on(30))
  })

  it('общий срок показывают, только когда он впереди дня', () => {
    const steps = [step('a', { due: on(29) })]

    expect(dueAhead(card(on(31), steps))).toEqual(on(31))
    expect(dueAhead(card(on(29), steps))).toBeNull()
    expect(dueAhead(card(on(28), steps))).toBeNull()
  })
})

describe('перенос на другой день (ADR 0296)', () => {
  const place = (from: ReturnType<typeof card>, date: string | null) => {
    const moved = daysMovedTo(from, date)
    const days = new Map(moved.subtasks.map((one) => [one.id, one.due]))

    return {
      due: moved.due,
      day: cardDay({
        ...from,
        due: moved.due,
        subtasks: from.subtasks.map((one) => ({
          ...one,
          due: days.get(one.id) ?? (days.has(one.id) ? null : one.due),
        })),
      }),
    }
  }

  it('карточка встаёт ровно туда, куда бросили, - в любую сторону; срок впереди неё не трогается', () => {
    const steps = [step('send', { due: on(28, '10:00') }), step('merge', { due: on(29) })]
    const from = card(on(31), steps)

    // Обе подзадачи съехались в один день: первой в нём та, у которой времени нет.
    expect(place(from, '2026-12-30')).toEqual({ due: on(31), day: on(30) })
    expect(place(from, '2026-12-22')).toEqual({ due: on(31), day: on(22, '10:00') })
  })

  it('срок едет с подзадачами, у которых свои дни: стоял на том же дне или остался бы позади', () => {
    const same = card(on(27, '18:00'), [
      step('collect', { due: on(27) }),
      step('upload', { due: on(27) }),
    ])

    expect(place(same, '2026-12-28')).toEqual({ due: on(28, '18:00'), day: on(28) })
    expect(place(same, '2026-12-26')).toEqual({ due: on(26, '18:00'), day: on(26) })
    // Срок был впереди, но новый день ещё дальше.
    expect(place(card(on(29), [step('send', { due: on(28) })]), '2026-12-31')).toEqual({
      due: on(31),
      day: on(31),
    })
    // Срок прошёл раньше, карточку держала поздняя проверка.
    expect(place(card(on(27), [step('check', { due: on(29) })]), '2026-12-30')).toEqual({
      due: on(30),
      day: on(30),
    })
  })

  it('стоит по сроку (подзадачи без дня) - едет срок, дальние дни остаются', () => {
    const from = card(on(28), [step('fix'), step('check', { due: on(30) })])
    const moved = daysMovedTo(from, '2026-12-29')

    expect(moved).toEqual({ due: on(29), subtasks: [] })
  })

  it('ни срока, ни дней - перенос даёт срок; «без срока» снимает всё', () => {
    const from = card(null, [step('fix')])

    expect(daysMovedTo(from, '2026-12-29')).toEqual({ due: on(29), subtasks: [] })
    expect(daysMovedTo(card(on(31), [step('a', { due: on(28) }), step('b')]), null)).toEqual({
      due: null,
      subtasks: [{ id: 'a', due: null }],
    })
  })

  it('всё отмечено - стоит на новом дне, даже если последняя подзадача была позже', () => {
    const from = card(on(28), [step('a', { done: true, due: on(31) })])

    expect(place(from, '2026-12-29')).toEqual({ due: on(29), day: on(29) })
  })
})

describe('замок и следующая подзадача (ADR 0296)', () => {
  const wait = step('merge', { waits: 'ревью Nathan', due: on(30) })

  it('держат, только когда ждут все неотмеченные', () => {
    expect(subtasksHold([])).toBe(false)
    expect(subtasksHold([wait, step('fix')])).toBe(false)
    expect(subtasksHold([wait, step('fix', { done: true })])).toBe(true)
    expect(subtasksHold([{ ...wait, done: true }])).toBe(false)
  })

  it('в дне недели - та, ради которой карточка в нём стоит; на канбане - которую можно делать', () => {
    const list = { due: on(31), subtasks: [wait, step('notes')] }

    expect(nextSubtask(list, '2026-12-30', '2026-12-28')?.id).toBe('merge')
    expect(nextSubtask(list, null, '2026-12-28')?.id).toBe('notes')
    // День проверки пришёл - на канбане она первая.
    expect(nextSubtask(list, null, '2026-12-30')?.id).toBe('merge')
    expect(nextSubtask({ due: null, subtasks: [wait] }, null, '2026-12-28')?.id).toBe('merge')
    expect(
      nextSubtask({ due: null, subtasks: [step('a', { done: true })] }, null, '2026-12-28'),
    ).toBeNull()
  })
})
