import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe } from 'vitest'

import { ACHIEVEMENT_GROUPS } from '@shared/claude-stats'

import { returns, fullWeeks, bestStreak, holidayDaysOff } from './achievement-metrics'
import {
  lineOf,
  tierOf,
  targetOf,
  forgottenSince,
  ACHIEVEMENT_RULES,
  evaluateAchievements,
} from './achievement-rules'
import { dayOf } from './stats-book'
import { StatsLedger } from './stats-ledger'

const NOW = Date.parse('2026-10-19T15:00:00')

describe('правила ачивок', () => {
  it('у каждой ачивки экрана есть лестница, планки растут', () => {
    const ids = ACHIEVEMENT_GROUPS.flatMap((group) => group.items)

    expect(ids).toHaveLength(46)
    expect(new Set(ids).size).toBe(ids.length)

    for (const id of ids) {
      const { ladder } = ACHIEVEMENT_RULES[id]

      expect(ladder.length).toBeGreaterThan(0)
      expect(ladder.every((line, index) => index === 0 || line > (ladder[index - 1] ?? 0))).toBe(
        true,
      )
    }
  })

  it('тир, следующая планка и взятая планка', () => {
    const rule = ACHIEVEMENT_RULES['steady-hand']

    expect(tierOf(rule, 2)).toBe(0)
    expect(tierOf(rule, 9)).toBe(2)
    expect(targetOf(rule, 2)).toBe(14)
    expect(lineOf(rule, 2)).toBe(7)
    expect(lineOf(rule, 0)).toBeNull()
    expect(targetOf(rule, 5)).toBeNull()
  })

  it('веха - одна планка; «Thanks» - два бесплатных способа', () => {
    const states = evaluateAchievements({
      ...Object.fromEntries(Object.keys(ACHIEVEMENT_RULES).map((id) => [id, 0])),
      forks: 1,
      thanks: 2,
    } as never)
    const forked = states.find((state) => state.id === 'forked')
    const thanks = states.find((state) => state.id === 'thanks')

    expect(forked).toMatchObject({ tier: 1, steps: 1, target: null, line: 1 })
    expect(thanks).toMatchObject({ tier: 2, steps: 2, target: null, line: 2 })
  })

  it('взятый тир - пол: честный пересчёт цифры его не гасит', () => {
    const states = evaluateAchievements({ minutes: 0 } as never, new Map([['hours-in-panel', 2]]))

    expect(states.find((state) => state.id === 'hours-in-panel')).toMatchObject({
      tier: 2,
      target: 6000,
      line: 600,
    })
  })

  it('перекалибровка забывает только сдвинутое после версии книги', () => {
    const moves = { 2: ['quarter' as const], 3: ['shell' as const] }

    expect([...forgottenSince(1, 3, moves)].sort()).toEqual(['quarter', 'shell'])
    expect([...forgottenSince(2, 3, moves)]).toEqual(['shell'])
    expect(forgottenSince(3, 3, moves).size).toBe(0)
  })
})

describe('календарь привычки', () => {
  it('серия, полные недели, возвращения', () => {
    expect(bestStreak(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-05'])).toBe(3)

    const week = ['12', '13', '14', '15', '16', '17', '18'].map((day) => `2026-10-${day}`)

    expect(fullWeeks(week)).toBe(1)
    expect(fullWeeks(week.slice(1))).toBe(0)
    expect(returns(['2026-10-01', '2026-10-09', '2026-10-10'])).toBe(1)
    expect(returns(['2026-10-01', '2026-10-08'])).toBe(0)
  })

  it('праздники без панели - только прошедшие и после начала счёта', () => {
    const active = new Set(['2026-12-25'])

    expect(holidayDaysOff(active, '2026-12-01', '2026-12-27')).toBe(2)
    expect(holidayDaysOff(active, '2026-12-01', '2027-01-05')).toBe(8)
    expect(holidayDaysOff(new Set(), null, '2027-01-05')).toBe(0)
  })
})

describe('книга на диске', () => {
  it('момент тира записывается раз; минуты проектов объединяются', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'stats-ledger-'))
    const path = join(dir, 'statistics.json')
    let clock = NOW
    const ledger = await StatsLedger.load(path, { onChange: () => undefined, now: () => clock })

    ledger.update((book) => {
      const alpha = dayOf(book, 'p-a', 'alpha', '2026-10-19')
      const beta = dayOf(book, 'p-b', 'beta', '2026-10-19')

      for (let minute = 0; minute < 61; minute += 1) {
        alpha.minutes.mark(600 + minute)
        beta.minutes.mark(600 + minute)
      }
    })

    const first = ledger.achievements('2026-10-19')
    const hours = first.find((state) => state.id === 'hours-in-panel')

    // Час в двух проектах сразу - час, а не два: вторая планка (10 часов) не взята.
    expect(hours).toMatchObject({ tier: 1, value: 61, earned: { 1: NOW } })

    clock = NOW + 60_000

    expect(
      ledger.achievements('2026-10-19').find((s) => s.id === 'hours-in-panel')?.earned,
    ).toEqual({ 1: NOW })

    await ledger.flush()

    const saved = JSON.parse(await readFile(path, 'utf8')) as { earned: unknown; since: number }

    expect(saved.since).toBe(NOW)
    expect(saved.earned).toMatchObject({ 'hours-in-panel': { 1: NOW } })
  })

  it('нечитаемая книга откладывается в сторону, а не затирается', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'stats-ledger-'))
    const path = join(dir, 'statistics.json')

    await writeFile(path, '{ оборвано')
    await StatsLedger.load(path, { onChange: () => undefined, now: () => NOW })

    expect((await readdir(dir)).some((name) => name.startsWith('statistics.json.broken-'))).toBe(
      true,
    )
  })
})
