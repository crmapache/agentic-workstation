import { it, expect, describe } from 'vitest'

import type { AccountUsage } from '@shared/account-usage'

import { nextHits, sameHits, withHits, limitVerdicts } from './usage-hits'

const RESET_S = 1_796_295_600
const RESET = RESET_S * 1000
const NOW = RESET - 4 * 24 * 3600 * 1000

/** Строка CLI 2.1.331 об отказе по неделе: заголовки при этом говорят 93%. */
const weeklyRefusal = {
  type: 'rate_limit_event',
  rate_limit_info: {
    status: 'rejected',
    resetsAt: RESET_S,
    rateLimitType: 'seven_day',
    utilization: 0.93,
    unifiedWindows: {
      five_hour: { utilization: 0.12, resetsAt: RESET_S - 3600, status: 'allowed' },
      seven_day: {
        utilization: 0.93,
        resetsAt: RESET_S,
        status: 'rejected',
        surpassedThreshold: 1,
      },
    },
  },
}

/** Подставленный ответ живого процесса - одна неделя из заголовков. */
const fromHeaders: AccountUsage = {
  windows: [{ group: 'weekly', model: '', percent: 93, resetsAt: RESET, severity: '' }],
  extra: null,
  fetchedAt: NOW - 60_000,
}

describe('слово CLI о лимите', () => {
  it('отказ по неделе - неделя упёрлась, пять часов - можно', () => {
    expect(limitVerdicts(weeklyRefusal)).toEqual([
      { group: 'session', rejected: false, resetsAt: RESET - 3_600_000 },
      { group: 'weekly', rejected: true, resetsAt: RESET },
    ])
  })

  it('без окон по отдельности - по верхним полям; незнакомое окно не трогает экран', () => {
    const only = (rateLimitType: string) => ({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'rejected', resetsAt: RESET_S, rateLimitType },
    })

    expect(limitVerdicts(only('five_hour'))).toEqual([
      { group: 'session', rejected: true, resetsAt: RESET },
    ])
    expect(limitVerdicts(only('seven_day_opus'))).toEqual([])
    expect(limitVerdicts({ type: 'rate_limit_event' })).toEqual([])
  })

  it('«можно» снимает упёршееся окно; тот же отказ повторно - без новостей', () => {
    const hit = nextHits(new Map(), limitVerdicts(weeklyRefusal), NOW)
    const again = nextHits(hit, limitVerdicts(weeklyRefusal), NOW + 1000)
    const allowed = nextHits(
      hit,
      [{ group: 'weekly', rejected: false, resetsAt: RESET }],
      NOW + 2000,
    )

    expect([...hit.keys()]).toEqual(['weekly'])
    expect(sameHits(hit, again)).toBe(true)
    expect(allowed.size).toBe(0)
  })

  it('отказ без сброса окно не ставит: снять его было бы нечем', () => {
    expect(
      nextHits(new Map(), [{ group: 'weekly', rejected: true, resetsAt: null }], NOW).size,
    ).toBe(0)
  })
})

describe('расход с упёршимися окнами', () => {
  const hits = nextHits(new Map(), limitVerdicts(weeklyRefusal), NOW)

  it('отставшие 93% при отказе - полные 100%, как на claude.ai', () => {
    expect(withHits(fromHeaders, hits, NOW)?.windows).toEqual([
      { group: 'weekly', model: '', percent: 100, resetsAt: RESET, severity: 'critical' },
    ])
  })

  it('окна нет в цифрах - встаёт на своё место; цифр нет вовсе - расход из отказа', () => {
    const session = nextHits(
      new Map(),
      [{ group: 'session', rejected: true, resetsAt: RESET - 3_600_000 }],
      NOW,
    )

    expect(withHits(fromHeaders, session, NOW)?.windows.map((window) => window.group)).toEqual([
      'session',
      'weekly',
    ])
    expect(withHits(undefined, hits, NOW)).toEqual({
      windows: [
        { group: 'weekly', model: '', percent: 100, resetsAt: RESET, severity: 'critical' },
      ],
      extra: null,
      fetchedAt: NOW,
    })
  })

  it('сброс прошёл - отказ больше не в силе, цифры как есть', () => {
    expect(withHits(fromHeaders, hits, RESET + 1)).toBe(fromHeaders)
    expect(withHits(undefined, hits, RESET + 1)).toBeUndefined()
  })

  it('окно одной модели не путается с неделей тарифа', () => {
    const scoped: AccountUsage = {
      ...fromHeaders,
      windows: [
        { group: 'weekly', model: 'Fable', percent: 0, resetsAt: RESET, severity: 'normal' },
        ...fromHeaders.windows,
      ],
    }

    expect(withHits(scoped, hits, NOW)?.windows.map((one) => [one.model, one.percent])).toEqual([
      ['', 100],
      ['Fable', 0],
    ])
  })
})
