import { it, expect, describe } from 'vitest'

import type { TrackerDueWire, TrackerChecksWire } from './planning-wire-types'
import { compareDue, hasOpenWork, attentionDue } from './tracker-attention'

const day = (date: string, time: string | null = null): TrackerDueWire => ({ date, time })

const task = (
  due: TrackerDueWire | null,
  checks?: TrackerChecksWire,
  done = false,
): { due: TrackerDueWire | null; done: boolean; checks?: TrackerChecksWire } => ({
  due,
  done,
  ...(checks && { checks }),
})

describe('срок внимания задачи (ADR 0237)', () => {
  it('сроки по порядку: без срока последним, день без времени раньше того же дня со временем', () => {
    const sorted = [
      null,
      day('2026-12-18', '09:00'),
      day('2026-12-20'),
      day('2026-12-18'),
      day('2026-12-18', '14:30'),
    ].sort(compareDue)

    expect(sorted).toEqual([
      day('2026-12-18'),
      day('2026-12-18', '09:00'),
      day('2026-12-18', '14:30'),
      day('2026-12-20'),
      null,
    ])
  })

  it('ближайший из своего срока и срока пункта; IDE старше пунктов - свой срок', () => {
    expect(attentionDue(task(day('2026-12-25'), { open: 1, next: day('2026-12-18') }))).toEqual(
      day('2026-12-18'),
    )
    expect(attentionDue(task(day('2026-12-17'), { open: 2, next: day('2026-12-18') }))).toEqual(
      day('2026-12-17'),
    )
    expect(attentionDue(task(null, { open: 1, next: day('2026-12-18', '10:00') }))).toEqual(
      day('2026-12-18', '10:00'),
    )
    expect(attentionDue(task(day('2026-12-25'), { open: 1, next: null }))).toEqual(
      day('2026-12-25'),
    )
    expect(attentionDue(task(day('2026-12-25')))).toEqual(day('2026-12-25'))
    expect(attentionDue(task(null))).toBeNull()
  })

  it('день карточки знает и подзадачи (ADR 0296): он вместо срока; IDE старше подзадач - срок', () => {
    const own = task(day('2026-12-25'))

    expect(attentionDue({ ...own, day: day('2026-12-18') })).toEqual(day('2026-12-18'))
    expect(attentionDue({ ...own, day: null })).toBeNull()
    expect(attentionDue(own)).toEqual(day('2026-12-25'))
  })

  it('у сделанной свой срок не в счёт - только пункты', () => {
    expect(attentionDue(task(day('2026-12-10'), undefined, true))).toBeNull()
    expect(
      attentionDue(task(day('2026-12-10'), { open: 1, next: day('2026-12-18') }, true)),
    ).toEqual(day('2026-12-18'))
  })

  it('открытая работа - не сделана или есть открытые пункты', () => {
    expect(hasOpenWork(task(null))).toBe(true)
    expect(hasOpenWork(task(null, { open: 0, next: null }, true))).toBe(false)
    expect(hasOpenWork(task(null, undefined, true))).toBe(false)
    expect(hasOpenWork(task(null, { open: 1, next: null }, true))).toBe(true)
  })
})
