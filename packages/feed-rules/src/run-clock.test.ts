import { it, expect, describe } from 'vitest'

import { runWorked, stepWorked } from './run-clock'

const MINUTE = 60_000

describe('часы прогона', () => {
  it('идущий: до сейчас, без пауз, промежутков и идущей стоянки', () => {
    const run = { startedAt: 0, finishedAt: 0, idle: MINUTE, rested: 2 * MINUTE, restingSince: 0 }

    expect(runWorked(run, 10 * MINUTE)).toBe(7 * MINUTE)
    expect(runWorked({ ...run, restingSince: 9 * MINUTE }, 10 * MINUTE)).toBe(6 * MINUTE)
  })

  it('кончился: до конца, а не до сейчас; идущая стоянка у кончившегося не вычитается', () => {
    expect(runWorked({ startedAt: 0, finishedAt: 5 * MINUTE }, 60 * MINUTE)).toBe(5 * MINUTE)
    expect(
      runWorked({ startedAt: 0, finishedAt: 5 * MINUTE, restingSince: MINUTE }, 60 * MINUTE),
    ).toBe(5 * MINUTE)
  })

  it('IDE без учёта пауз (старая, у телефона) - без вычетов', () => {
    expect(runWorked({ startedAt: MINUTE, finishedAt: 0 }, 4 * MINUTE)).toBe(3 * MINUTE)
  })

  it('шаг: не начат - ноль; идёт - без своей стоянки и стоянки прогона', () => {
    const run = { finishedAt: 0, restingSince: 8 * MINUTE }

    expect(stepWorked({ startedAt: 0, finishedAt: 0 }, 10 * MINUTE, run)).toBe(0)
    expect(
      stepWorked({ startedAt: 2 * MINUTE, finishedAt: 0, rested: MINUTE }, 10 * MINUTE, run),
    ).toBe(5 * MINUTE)
    expect(stepWorked({ startedAt: 2 * MINUTE, finishedAt: 4 * MINUTE }, 10 * MINUTE, run)).toBe(
      2 * MINUTE,
    )
    // Стоянка прогона началась раньше шага - вычитается только с начала шага.
    expect(stepWorked({ startedAt: 500, finishedAt: 0, rested: 0 }, 1000, run)).toBe(500)
    expect(
      stepWorked({ startedAt: 500, finishedAt: 0 }, 1000, { restingSince: 900, finishedAt: 0 }),
    ).toBe(400)
  })

  it('шаг без прогона рядом - только свои стоянки', () => {
    expect(stepWorked({ startedAt: MINUTE, finishedAt: 0, rested: MINUTE }, 5 * MINUTE)).toBe(
      3 * MINUTE,
    )
  })
})
