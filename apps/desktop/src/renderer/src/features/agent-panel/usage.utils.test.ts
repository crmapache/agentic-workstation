import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { UsageWindow, AccountUsage } from '@shared/account-usage'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '@shared/time-units'

import {
  usageRings,
  windowTone,
  busiestWindow,
  windowPercent,
  formatRemaining,
  availableAgainAt,
} from './usage.utils'

const NOW = Date.parse('2026-10-17T22:00:00Z')

const window = (change: Partial<UsageWindow>): UsageWindow => ({
  group: 'session',
  model: '',
  percent: 0,
  resetsAt: NOW + HOUR_MS,
  ...change,
})

const t = ((key: string) => key) as unknown as TFunction

const usage = (windows: UsageWindow[], extra: AccountUsage['extra'] = null): AccountUsage => ({
  windows,
  extra,
  fetchedAt: NOW,
})

describe('лимиты на экране', () => {
  it('окно, чей сброс прошёл, - пустое, а не вчерашнее', () => {
    expect(windowPercent(window({ percent: 80 }), NOW)).toBe(80)
    expect(windowPercent(window({ percent: 80, resetsAt: NOW - 1 }), NOW)).toBe(0)
  })

  it('полоса экрана аккаунтов и кольцо под полем - одного тона, по темпу до сброса', () => {
    // Случай со скриншота: 58% пяти часов за первые полчаса и 66% недели в её середине.
    const session = window({ percent: 58, resetsAt: NOW + 4 * HOUR_MS + 30 * MINUTE_MS })
    const week = window({ group: 'weekly', percent: 66, resetsAt: NOW + 3 * DAY_MS + 11 * HOUR_MS })
    const rings = usageRings(usage([session, week]), NOW, t, '12h')

    expect([windowTone(session, NOW), windowTone(week, NOW)]).toEqual(['danger', 'high'])
    expect(rings.map((ring) => ring.tone)).toEqual(['danger', 'high'])
  })

  it('сколько до сброса - днями, часами, минутами', () => {
    expect(formatRemaining(3 * 24 * HOUR_MS + 4 * HOUR_MS + 5 * MINUTE_MS)).toBe('3d 4h')
    expect(formatRemaining(2 * HOUR_MS + 5 * MINUTE_MS)).toBe('2h 05m')
    expect(formatRemaining(12 * MINUTE_MS)).toBe('12m')
    expect(formatRemaining(10_000)).toBe('1m')
  })

  it('на индикатор - самое занятое окно тарифа, неделя модели не в счёт', () => {
    const picked = busiestWindow(
      usage([
        window({ percent: 40 }),
        window({ group: 'weekly', percent: 70 }),
        window({ group: 'weekly', model: 'Fable', percent: 99 }),
      ]),
      NOW,
    )

    expect(picked?.percent).toBe(70)
  })

  it('снова доступен - по позднему из упёршихся окон; при доплате ждать нечего', () => {
    const full = usage([
      window({ percent: 100, resetsAt: NOW + HOUR_MS }),
      window({ group: 'weekly', percent: 100, resetsAt: NOW + 5 * HOUR_MS }),
    ])

    expect(availableAgainAt(full, NOW)).toBe(NOW + 5 * HOUR_MS)
    expect(availableAgainAt({ ...full, extra: { percent: 3 } }, NOW)).toBeNull()
    expect(availableAgainAt(usage([window({ percent: 50 })]), NOW)).toBeNull()
  })

  it('отказ лимита от CLI - в силе и при отставших цифрах, и при доплате; прошедший не в счёт', () => {
    const half = usage([window({ percent: 50, resetsAt: NOW + HOUR_MS })])
    const full = usage([window({ percent: 100, resetsAt: NOW + 5 * HOUR_MS })])

    expect(availableAgainAt(half, NOW, NOW + 2 * HOUR_MS)).toBe(NOW + 2 * HOUR_MS)
    expect(availableAgainAt({ ...half, extra: { percent: 3 } }, NOW, NOW + HOUR_MS)).toBe(
      NOW + HOUR_MS,
    )
    expect(availableAgainAt(full, NOW, NOW + 2 * HOUR_MS)).toBe(NOW + 5 * HOUR_MS)
    expect(availableAgainAt(half, NOW, NOW - MINUTE_MS)).toBeNull()
  })

  it('кольца - на каждое окно в порядке сервера, темп - только у недель', () => {
    const rings = usageRings(
      usage([
        window({ group: 'weekly', percent: 70 }),
        window({ percent: 40 }),
        window({ group: 'weekly', model: 'Fable', percent: 99 }),
      ]),
      NOW,
      t,
      '24h',
    )

    expect(rings.map((ring) => ring.label)).toEqual([
      'agentPanel.usage.weekly',
      'agentPanel.usage.session',
      'agentPanel.usage.weeklyModel',
    ])
    expect(rings.map((ring) => ring.value)).toEqual([70, 40, 99])
    expect(rings[0]?.pace).not.toBeNull()
    expect(rings[1]?.pace).toBeNull()
  })

  it('месяц Kimi Code - окно тарифа: своя подпись, тон по темпу месяца, держит доступность', () => {
    const month = window({ group: 'monthly', percent: 100, resetsAt: NOW + 3 * DAY_MS })
    const rings = usageRings(usage([window({ percent: 20 }), month]), NOW, t, '24h')

    expect(rings.map((ring) => ring.label)).toEqual([
      'agentPanel.usage.session',
      'agentPanel.usage.monthly',
    ])
    expect(rings[1]?.pace).toBeNull()
    expect(busiestWindow(usage([window({ percent: 20 }), month]), NOW)?.group).toBe('monthly')
    expect(availableAgainAt(usage([month]), NOW)).toBe(NOW + 3 * DAY_MS)
    // Четверть месяца за первые сутки из тридцати - быстрее ровного темпа.
    const early = window({ group: 'monthly', percent: 25, resetsAt: NOW + 29 * DAY_MS })

    expect(usageRings(usage([early]), NOW, t, '24h')[0]?.tone).not.toBe('success')
  })

  it('упёршееся окно при доплате горит, остальные - нет', () => {
    const rings = usageRings(
      usage([window({ percent: 40 }), window({ group: 'weekly', percent: 100 })], {
        percent: 3,
      }),
      NOW,
      t,
      '24h',
    )

    expect(rings.map((ring) => ring.burning)).toEqual([false, true])
  })

  it('подсказка кольца говорит, когда сброс', () => {
    const rings = usageRings(usage([window({ group: 'weekly', percent: 10 })]), NOW, t, '24h')

    expect(rings[0]?.hint).toContain('agentPanel.usage.resetsIn')
  })

  it('справка кольца: сброс у всех окон, темп и перерасход - только у недели', () => {
    // Второй день недели: ровный темп - 28%, 70% обгоняют его на 42 - тревога.
    const [week, session] = usageRings(
      usage([
        window({ group: 'weekly', percent: 70, resetsAt: NOW + 6 * DAY_MS }),
        window({ percent: 40 }),
      ]),
      NOW,
      t,
      '24h',
    )

    expect(week?.details.rows.map((row) => row.key)).toEqual(['reset', 'pace', 'over'])
    expect(week?.details.rows.at(-1)?.tone).toBe('danger')
    expect(session?.details.rows.map((row) => row.key)).toEqual(['reset'])
    expect(session?.details.note).toBeUndefined()
  })

  it('неделя медленнее ровного темпа - запас, а не перерасход', () => {
    const [week] = usageRings(
      usage([window({ group: 'weekly', percent: 10, resetsAt: NOW + 6 * DAY_MS })]),
      NOW,
      t,
      '24h',
    )

    expect(week?.details.rows.at(-1)).toMatchObject({ key: 'reserve', tone: 'success' })
  })

  it('справка горящего кольца говорит о доплате, старые цифры - о давности', () => {
    const [burning] = usageRings(
      usage([window({ group: 'weekly', percent: 100 })], { percent: 3 }),
      NOW,
      t,
      '24h',
    )
    const [stale] = usageRings(
      { ...usage([window({ percent: 40 })]), fetchedAt: NOW - 20 * MINUTE_MS },
      NOW,
      t,
      '24h',
    )

    expect(burning?.details.note).toBe('agentPanel.usage.extraPercent')
    expect(stale?.details.note).toBe('agentPanel.usage.updated')
  })

  it('оплата по расходу: рядом с кольцом сумма, в справке - из какого предела', () => {
    const [ring] = usageRings(
      usage([
        window({
          group: 'spend',
          percent: 11.6,
          resetsAt: null,
          spent: { used: 289.76, limit: 2500, currency: 'USD' },
        }),
      ]),
      NOW,
      t,
      '24h',
    )

    expect(ring).toMatchObject({ key: 'spend', label: 'agentPanel.usage.spend', text: '$290' })
    expect(ring?.details.rows).toEqual([
      { key: 'spent', label: 'agentPanel.usage.tip.spent', value: 'agentPanel.usage.spentOf' },
    ])
  })

  it('сброс прошёл - строки сброса нет', () => {
    const [ring] = usageRings(usage([window({ percent: 40, resetsAt: NOW - 1 })]), NOW, t, '24h')

    expect(ring?.details.rows).toEqual([])
  })
})
