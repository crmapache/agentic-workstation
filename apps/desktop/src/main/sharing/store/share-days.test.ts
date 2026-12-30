import { it, expect, describe } from 'vitest'

import type { ShareDay } from './share-days'
import { usageOn, addSpent, NO_USAGE, parseDays, monthUsage } from './share-days'

const TODAY = '2026-12-30'

/** Полдень по местным часам: день не зависит от пояса, где идут тесты. */
const NOON = new Date(2026, 11, 29, 12).getTime()

const spend = (days: ShareDay[], day: string, tokens: number, turns = 1) =>
  addSpent(days, day, { turns, tokens })

describe('расход ключа по дням', () => {
  it('сегодня - только сегодняшний день, месяц - 30 дней вместе с ним', () => {
    const days = [
      ['2026-11-30', 1000],
      ['2026-12-01', 200],
      ['2026-12-29', 30],
      [TODAY, 4],
      [TODAY, 5],
    ].reduce<ShareDay[]>((all, [day, tokens]) => spend(all, String(day), Number(tokens)), [])

    expect(usageOn(days, TODAY)).toEqual({ turns: 2, tokens: 9 })
    expect(monthUsage(days, TODAY)).toEqual({ turns: 4, tokens: 239 })
    // День старше окна не копится в книге.
    expect(days.map(({ day }) => day)).toEqual(['2026-12-01', '2026-12-29', TODAY])
  })

  it('без новых трат окно само уходит вперёд', () => {
    const days = spend([], '2026-12-01', 200)

    expect(monthUsage(days, TODAY).tokens).toBe(200)
    expect(monthUsage(days, '2026-12-31')).toEqual(NO_USAGE)
    expect(usageOn(days, TODAY)).toEqual(NO_USAGE)
  })

  it('поправка к запросу, начатому вчера, снимается со вчерашнего дня', () => {
    const days = spend(spend([], '2026-12-29', 500, 0), TODAY, -400)

    expect(usageOn(days, TODAY)).toEqual({ turns: 1, tokens: 0 })
    expect(monthUsage(days, TODAY)).toEqual({ turns: 1, tokens: 100 })
  })

  it('перелёт на запад вернул вчерашний день: записанное «завтра» в месяце остаётся', () => {
    const days = spend(spend([], TODAY, 10), '2026-12-29', 5)

    expect(days.map(({ day }) => day)).toEqual(['2026-12-29', TODAY])
    expect(monthUsage(days, '2026-12-29').tokens).toBe(15)
  })
})

describe('дни из книги', () => {
  it('кривая запись не роняет остальные', () => {
    const days = [{ day: TODAY, turns: 1, tokens: 7 }, { day: 'x', tokens: 9 }, null]

    expect(parseDays({ days }, 0)).toEqual([{ day: TODAY, turns: 1, tokens: 7 }])
  })

  it('прежняя книга без дней: остаток - дню выпуска, месяц сходится со «всего»', () => {
    const old = {
      day: TODAY,
      today: { turns: 1, tokens: 40 },
      total: { turns: 3, tokens: 100 },
    }

    expect(parseDays(old, NOON)).toEqual([
      { day: '2026-12-29', turns: 2, tokens: 60 },
      { day: TODAY, turns: 1, tokens: 40 },
    ])
    expect(parseDays({ ...old, day: '2026-12-29' }, NOON)).toEqual([
      { day: '2026-12-29', turns: 3, tokens: 100 },
    ])
  })
})
