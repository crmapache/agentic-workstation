import type { DatabaseSync } from 'node:sqlite'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ProviderId } from '@shared/providers'
import type { StatsFilter } from '@shared/statistics'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '@shared/time-units'

import { openStatsDb } from '../stats-db'
import { StatsStore } from '../stats-store'
import { LiveNotes } from '../live/live-notes'
import { buildReport } from './stats-report'

/** Местная полночь 10 ноября 2026: дни теста - по часам машины, как у окна. */
const D0 = new Date(2026, 10, 10).getTime()
const ALL: StatsFilter = { source: 'all', project: null, provider: 'all' }

let db: DatabaseSync
let store: StatsStore
let notes: LiveNotes

const place = (path: string) => {
  const id = store.placeId(path)

  db.prepare('UPDATE places SET project = ? WHERE id = ?').run(path, id)

  return id
}

const answer = (
  key: number,
  ts: number,
  session: string,
  tokens: Partial<Record<string, number>> = {},
  project = '/p/a',
  provider: ProviderId = 'claude',
  model = 'claude-opus-5-5',
) =>
  db
    .prepare(
      `INSERT INTO answers (ts, key, file, place, session, model, input, output, cache_read,
         cache_write, cache_write_1h, fast, cost, subagent)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0)`,
    )
    .run(
      ts,
      key,
      place(project),
      store.sessionId(session, provider),
      model,
      tokens['input'] ?? 0,
      tokens['output'] ?? 0,
      tokens['cacheRead'] ?? 0,
      tokens['cacheWrite'] ?? 0,
      tokens['cost'] ?? 0,
    )

const turn = (
  session: string,
  start: number,
  end: number,
  exact = 0,
  project = '/p/a',
  provider: ProviderId = 'claude',
) =>
  db
    .prepare(
      `INSERT INTO turns (key, session, place, started_at, ended_at, work_ms, exact)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      `${exact ? 'x' : 'e'}:${session}:${start}`,
      store.sessionId(session, provider),
      place(project),
      start,
      end,
      end - start,
      exact,
    )

const prompt = (key: number, ts: number, session: string, human = 1, project = '/p/a') =>
  db
    .prepare('INSERT INTO prompts (ts, key, file, place, session, human) VALUES (?, ?, 1, ?, ?, ?)')
    .run(ts, key, place(project), store.sessionId(session, 'claude'), human)

const chat = (session: string) =>
  notes.write({ kind: 'ideSession', provider: 'claude', session, ideKind: 'panel', at: D0 })

const report = (from: number, to: number, filter = ALL, now = D0 + 12 * HOUR_MS) =>
  buildReport(db, { from, to }, filter, now)

beforeEach(() => {
  db = openStatsDb(':memory:')
  store = new StatsStore(db)
  notes = new LiveNotes(store)
})

afterEach(() => db.close())

describe('buildReport totals', () => {
  it('sums tokens, cost and cache share for the period only', () => {
    answer(1, D0 + HOUR_MS, 'S1', {
      input: 10,
      output: 20,
      cacheRead: 70,
      cacheWrite: 20,
      cost: 1.5,
    })
    answer(2, D0 + 2 * HOUR_MS, 'S2', { input: 5, output: 5, cost: 0.5 })
    answer(3, D0 + DAY_MS + HOUR_MS, 'S1', { input: 1000, cost: 9 })

    const { totals } = report(D0, D0 + DAY_MS)

    expect(totals.tokens).toEqual({ input: 15, output: 25, cacheRead: 70, cacheWrite: 20 })
    expect(totals.cost).toBeCloseTo(2)
    expect(totals.cacheShare).toBeCloseTo(70 / 105)
    expect(totals.answers).toBe(2)
    expect(totals.sessions).toBe(2)
  })

  it('counts human messages but not scenario steps or automatic turns', () => {
    prompt(1, D0 + HOUR_MS, 'S1')
    prompt(2, D0 + HOUR_MS + MINUTE_MS, 'S1', 0)
    prompt(3, D0 + 2 * HOUR_MS, 'RUN')
    notes.write({
      kind: 'ideSession',
      provider: 'claude',
      session: 'RUN',
      ideKind: 'scenario',
      at: D0,
    })

    expect(report(D0, D0 + DAY_MS).totals.prompts).toBe(1)
  })

  it('does not count what the IDE itself asks a model', () => {
    const own = place('/data/commit-message')

    db.prepare('UPDATE places SET service = 1 WHERE id = ?').run(own)
    prompt(1, D0 + HOUR_MS, 'S1')
    prompt(2, D0 + HOUR_MS, 'COMMIT', 1, '/data/commit-message')
    // Запись без папки - всё ещё сообщение человека, хотя служебные папки уже есть.
    db.prepare('UPDATE prompts SET place = NULL WHERE key = 1').run()

    expect(report(D0, D0 + DAY_MS).totals.prompts).toBe(1)
  })

  it('has no previous period when it would start before the data', () => {
    answer(1, D0 + HOUR_MS, 'S1', { output: 1 })
    answer(2, D0 + DAY_MS + HOUR_MS, 'S1', { output: 2 })

    expect(report(D0 + HOUR_MS, D0 + DAY_MS + HOUR_MS).previous).toBeNull()
    // Прошлый период начинается ровно с первой записи - он целиком в данных.
    expect(report(D0 + DAY_MS + HOUR_MS, D0 + 2 * DAY_MS + HOUR_MS).previous?.tokens.output).toBe(1)
  })
})

describe('buildReport agent time', () => {
  it('adds parallel agents for work and unites them for wall-clock time', () => {
    turn('S1', D0 + 10 * HOUR_MS, D0 + 10 * HOUR_MS + 30 * MINUTE_MS)
    turn('S2', D0 + 10 * HOUR_MS + 20 * MINUTE_MS, D0 + 11 * HOUR_MS)

    const { totals } = report(D0, D0 + DAY_MS)

    expect(totals.agentWorkMs).toBe(70 * MINUTE_MS)
    expect(totals.agentWorkEstimatedMs).toBe(70 * MINUTE_MS)
    expect(totals.agentWallMs).toBe(60 * MINUTE_MS)
  })

  it('lets a live turn replace the transcript estimate of the same session', () => {
    turn('S1', D0 + 10 * HOUR_MS, D0 + 11 * HOUR_MS)
    notes.write({
      kind: 'turn',
      note: {
        provider: 'claude',
        session: 'S1',
        project: '/p/a',
        startedAt: D0 + 10 * HOUR_MS,
        endedAt: D0 + 10 * HOUR_MS + 50 * MINUTE_MS,
        workMs: 40 * MINUTE_MS,
      },
    })

    const { totals } = report(D0, D0 + DAY_MS)

    expect(totals.agentWorkMs).toBe(40 * MINUTE_MS)
    expect(totals.agentWorkEstimatedMs).toBe(0)
  })

  it('measures how long agents worked while the human was away', () => {
    turn('S1', D0 + 10 * HOUR_MS, D0 + 10 * HOUR_MS + 30 * MINUTE_MS)
    notes.write({
      kind: 'presence',
      entries: Array.from({ length: 10 }, (_, index) => ({
        minute: (D0 + 10 * HOUR_MS) / MINUTE_MS + 10 + index,
        project: '/p/other',
      })),
    })

    const { totals, workSessions } = report(D0, D0 + DAY_MS)

    expect(totals.agentsWithoutYouMs).toBe(20 * MINUTE_MS)
    expect(totals.presenceMinutes).toBe(10)
    expect(workSessions).toEqual({ count: 1, longestMinutes: 10, averageMinutes: 10 })
  })

  it('splits by source and project', () => {
    answer(1, D0 + HOUR_MS, 'PANEL', { output: 3 }, '/p/a')
    answer(2, D0 + HOUR_MS, 'CLI', { output: 7 }, '/p/b')
    notes.write({
      kind: 'ideSession',
      provider: 'claude',
      session: 'PANEL',
      ideKind: 'panel',
      at: D0,
    })

    expect(report(D0, D0 + DAY_MS, { ...ALL, source: 'ide' }).totals.tokens.output).toBe(3)
    expect(report(D0, D0 + DAY_MS, { ...ALL, source: 'outside' }).totals.tokens.output).toBe(7)
    expect(report(D0, D0 + DAY_MS, { ...ALL, project: '/p/b' }).totals.tokens.output).toBe(7)
  })

  it('splits by provider and keeps the human numbers for every provider', () => {
    answer(1, D0 + HOUR_MS, 'S1', { output: 3, cost: 1 })
    answer(2, D0 + HOUR_MS, 'T1', { output: 7, cost: 2 }, '/p/a', 'codex', 'gpt-6-sol')
    answer(3, D0 + HOUR_MS, 'ses_1', { output: 11 }, '/p/a', 'opencode', 'qwen-haiku-distill')
    turn('T1', D0 + 2 * HOUR_MS, D0 + 2 * HOUR_MS + 30 * MINUTE_MS, 0, '/p/a', 'codex')
    notes.write({
      kind: 'presence',
      entries: [{ minute: (D0 + HOUR_MS) / MINUTE_MS, project: '/p/a' }],
    })
    notes.write({
      kind: 'scenarioRun',
      note: {
        runId: 'run-codex',
        provider: 'codex',
        project: '/p/a',
        scenario: 'Fix lint',
        startedAt: D0 + HOUR_MS,
        endedAt: D0 + 2 * HOUR_MS,
        state: 'done',
        cost: 0.5,
        tokens: 100,
        activeMs: MINUTE_MS,
      },
    })

    const codex = report(D0, D0 + DAY_MS, { ...ALL, provider: 'codex' })
    const claude = report(D0, D0 + DAY_MS, { ...ALL, provider: 'claude' })
    const all = report(D0, D0 + DAY_MS)

    expect(codex.totals).toMatchObject({ cost: 2, agentWorkMs: 30 * MINUTE_MS, presenceMinutes: 1 })
    expect(codex.totals.tokens.output).toBe(7)
    expect(codex.scenarios.runs).toBe(1)
    expect(claude.totals).toMatchObject({ cost: 1, agentWorkMs: 0, presenceMinutes: 1 })
    expect(claude.scenarios.runs).toBe(0)
    expect(all.totals.tokens.output).toBe(21)
    // Модель открытых моделей с «haiku» в имени - не семья Claude; модели - у своих провайдеров.
    expect(all.models.map((row) => [row.provider, row.model, row.family])).toEqual([
      ['codex', 'gpt-6-sol', 'other'],
      ['claude', 'claude-opus-5-5', 'opus'],
      ['opencode', 'qwen-haiku-distill', 'other'],
    ])
  })

  it('keeps one session id apart for two providers', () => {
    answer(1, D0 + HOUR_MS, 'SAME', { output: 3 })
    answer(2, D0 + HOUR_MS, 'SAME', { output: 7 }, '/p/a', 'codex', 'gpt-6-sol')
    notes.write({
      kind: 'ideSession',
      provider: 'codex',
      session: 'SAME',
      ideKind: 'panel',
      at: D0,
    })

    expect(report(D0, D0 + DAY_MS).totals.sessions).toBe(2)
    expect(report(D0, D0 + DAY_MS, { ...ALL, source: 'ide' }).totals.tokens.output).toBe(7)
  })
})

describe('buildReport projects of the person', () => {
  const present = (project: string, minutes: number, from = D0 + 9 * HOUR_MS) =>
    notes.write({
      kind: 'presence',
      entries: Array.from({ length: minutes }, (_, index) => ({
        minute: from / MINUTE_MS + index,
        project,
      })),
    })

  it('puts time and chat messages of each project side by side', () => {
    chat('A')
    chat('B')
    present('/p/a', 5)
    present('/p/b', 30, D0 + 11 * HOUR_MS)
    prompt(1, D0 + 9 * HOUR_MS, 'A')
    prompt(2, D0 + 9 * HOUR_MS + MINUTE_MS, 'A')
    prompt(3, D0 + 11 * HOUR_MS, 'B', 1, '/p/b')
    // Написал с телефона: сообщение есть, а у окна человека не было.
    prompt(4, D0 + 12 * HOUR_MS, 'B', 1, '/p/phone')

    expect(report(D0, D0 + DAY_MS).personProjects).toEqual([
      { project: '/p/b', presenceMinutes: 30, prompts: 1 },
      { project: '/p/a', presenceMinutes: 5, prompts: 2 },
      { project: '/p/phone', presenceMinutes: 0, prompts: 1 },
    ])
  })

  it('leaves out runs outside the chats of the IDE and turns nobody typed', () => {
    chat('A')
    prompt(1, D0 + HOUR_MS, 'A')
    prompt(2, D0 + HOUR_MS + MINUTE_MS, 'A', 0)
    prompt(3, D0 + HOUR_MS, 'CLI', 1, '/tmp/probe')

    expect(report(D0, D0 + DAY_MS).personProjects).toEqual([
      { project: '/p/a', presenceMinutes: 0, prompts: 1 },
    ])
  })

  it('follows the period and the project filter', () => {
    chat('A')
    present('/p/a', 5)
    present('/p/b', 5)
    present('/p/a', 7, D0 + DAY_MS + HOUR_MS)
    prompt(1, D0 + DAY_MS + HOUR_MS, 'A')

    expect(report(D0, D0 + DAY_MS, { ...ALL, project: '/p/a' }).personProjects).toEqual([
      { project: '/p/a', presenceMinutes: 5, prompts: 0 },
    ])
  })
})

describe('buildReport habits and series', () => {
  it('counts streaks from presence and human messages', () => {
    const minuteOf = (day: number) => (D0 + day * DAY_MS + 9 * HOUR_MS) / MINUTE_MS

    notes.write({
      kind: 'presence',
      entries: [-2, -1].map((day) => ({ minute: minuteOf(day), project: '/p/a' })),
    })
    prompt(1, D0 - 5 * DAY_MS + HOUR_MS, 'S1')

    expect(report(D0, D0 + DAY_MS).streaks).toEqual({ current: 2, best: 2, activeToday: false })
  })

  it('buckets a day by local hours', () => {
    answer(1, D0 + 9 * HOUR_MS + 5 * MINUTE_MS, 'S1', { output: 4 })
    answer(2, D0 + 9 * HOUR_MS + 50 * MINUTE_MS, 'S1', { output: 6 })
    turn('S1', D0 + 9 * HOUR_MS + 30 * MINUTE_MS, D0 + 10 * HOUR_MS + 15 * MINUTE_MS)

    const { series } = report(D0, D0 + DAY_MS)

    expect(series.bucket).toBe('hour')
    expect(series.points).toHaveLength(24)
    expect(series.points[9]).toMatchObject({ tokens: 10, agentMinutes: 30 })
    expect(series.points[10]).toMatchObject({ tokens: 0, agentMinutes: 15 })
  })

  it('splits agent minutes of each hour by human presence', () => {
    turn('S1', D0 + 9 * HOUR_MS + 30 * MINUTE_MS, D0 + 10 * HOUR_MS + 15 * MINUTE_MS)
    // Человек у окна с 9:40 до 9:50 - в другом проекте: «без тебя» считается по всей IDE.
    notes.write({
      kind: 'presence',
      entries: Array.from({ length: 10 }, (_, index) => ({
        minute: (D0 + 9 * HOUR_MS) / MINUTE_MS + 40 + index,
        project: '/p/other',
      })),
    })

    const { series, totals } = report(D0, D0 + DAY_MS)

    expect(series.points[9]).toMatchObject({ agentMinutes: 30, agentsWithoutYouMinutes: 20 })
    expect(series.points[10]).toMatchObject({ agentMinutes: 15, agentsWithoutYouMinutes: 15 })
    expect(totals.agentsWithoutYouMs).toBe(35 * MINUTE_MS)
  })

  it('buckets a week by hours and a longer period by days', () => {
    expect(report(D0 - 6 * DAY_MS, D0 + DAY_MS).series).toMatchObject({ bucket: 'hour' })
    expect(report(D0 - 6 * DAY_MS, D0 + DAY_MS).series.points).toHaveLength(7 * 24)
    expect(report(D0 - 7 * DAY_MS, D0 + DAY_MS).series.bucket).toBe('day')
  })
})
