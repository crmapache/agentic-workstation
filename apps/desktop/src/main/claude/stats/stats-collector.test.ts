import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach } from 'vitest'

import type { CliMessage } from '../cli/cli-messages'
import type { HeldRequest } from '../conversation/pending-requests'
import type { DayRecord } from './day-record'
import { projectKeyOf } from './edit-lines'
import { StatsCollector } from './stats-collector'
import { StatsLedger } from './stats-ledger'

const PROJECT = '/work/alpha'
const START = Date.parse('2026-10-19T07:30:00')

const chat = {
  id: 'c1',
  projectPath: PROJECT,
  sessionId: 's1',
  groupId: 'c1',
  depth: 0,
  status: 'running' as const,
}

let collectors: StatsCollector[] = []

afterEach(() => {
  for (const collector of collectors) collector.dispose()

  collectors = []
})

const setup = async () => {
  let clock = START
  const ledger = await StatsLedger.load(
    join(await mkdtemp(join(tmpdir(), 'stats-collector-')), 'statistics.json'),
    { onChange: () => undefined, now: () => clock },
  )
  const collector = new StatsCollector({
    ledger,
    conversations: () => [chat],
    now: () => clock,
  })

  collectors.push(collector)

  const today = (): DayRecord | undefined =>
    ledger.read((book) => book.projects.get(projectKeyOf(PROJECT))?.days.get('2026-10-19'))

  return { ledger, collector, today, tick: (ms: number) => (clock += ms) }
}

const toolUse = (id: string, name: string, input: Record<string, unknown>): CliMessage => ({
  type: 'assistant',
  message: { model: 'claude-opus-5', content: [{ type: 'tool_use', id, name, input }] },
})

const toolResult = (id: string, isError = false): CliMessage => ({
  type: 'user',
  message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: isError }] },
})

describe('сборщик статистики', () => {
  it('правка считается, когда приземлилась; отказанная и упавшая - нет', async () => {
    const { collector, today } = await setup()
    const edit = { file_path: '/work/alpha/src/a.test.ts', old_string: 'a', new_string: 'b' }

    collector.message(chat, toolUse('t1', 'Edit', edit), '')
    collector.message(chat, toolUse('t2', 'Edit', edit), '')
    collector.message(chat, toolUse('t3', 'mcp__github__search', {}), '')
    collector.message(chat, toolResult('t1'), '')
    collector.message(chat, toolResult('t2', true), '')

    expect(today()).toMatchObject({ edits: 1, linesAdded: 1, singleLineEdits: 1 })
    expect(today()?.tools).toEqual({ Edit: 2, MCP: 1 })
    expect(today()?.files.size).toBe(1)

    collector.message(
      chat,
      { type: 'result', duration_ms: 12_000, total_cost_usd: 0.3, num_turns: 2, result: 'ok' },
      '',
    )

    expect(today()).toMatchObject({ turns: 1, quickTurns: 1, testTurns: 1, maxFilesInTurn: 1 })
    expect(today()?.models).toEqual({ Opus: 1 })
    expect(today()?.cost).toBeCloseTo(0.3)
  })

  it('рукопожатие процесса после --resume - не ход; цена хода - прирост итога сессии', async () => {
    const { collector, today } = await setup()

    collector.message(chat, { type: 'result', num_turns: 0, result: '' }, '')
    collector.message(
      chat,
      { type: 'result', duration_ms: 1, total_cost_usd: 1, num_turns: 1, result: 'a' },
      '',
    )
    collector.message(
      chat,
      { type: 'result', duration_ms: 1, total_cost_usd: 1.5, num_turns: 1, result: 'b' },
      '',
    )

    expect(today()?.turns).toBe(2)
    expect(today()?.cost).toBeCloseTo(1.5)
  })

  it('список задач, выполненный целиком, - одно дело, сколько его ни пиши', async () => {
    const { collector, today } = await setup()
    const done = { todos: [{ status: 'completed' }, { status: 'completed' }] }

    collector.message(chat, toolUse('a', 'TodoWrite', done), '')
    collector.message(chat, toolUse('b', 'TodoWrite', done), '')

    expect(today()?.todosDone).toBe(1)
  })

  it('сообщение: вложения, цитаты, команда, раннее утро; разговор - раз в день', async () => {
    const { collector, today } = await setup()
    const draft = {
      tokens: [
        { kind: 'chip' as const, chip: { kind: 'file' as const, value: 'a.ts' } },
        { kind: 'chip' as const, chip: { kind: 'img' as const, value: 'Image #1', data: 'x' } },
        { kind: 'chip' as const, chip: { kind: 'quote' as const, value: 'ref1' } },
      ],
      quotes: ['> он сказал'],
    }

    collector.prompt(chat, '/compact please', 1, draft)
    collector.prompt(chat, 'ещё', 0)

    expect(today()).toMatchObject({
      prompts: 2,
      attachments: 2,
      quotes: 2,
      earlyPrompts: 2,
      sessions: 1,
    })
    expect([...(today()?.slash ?? [])]).toEqual(['compact'])
  })

  it('окно лимита - раз на окно и аккаунт; недельное не в счёт', async () => {
    const { collector, today } = await setup()
    const limit = (type: string): CliMessage => ({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'rejected', rateLimitType: type, resetsAt: START / 1000 + 3600 },
    })

    collector.message(chat, limit('five_hour'), 'acc-1')
    collector.message(chat, limit('five_hour'), 'acc-1')
    collector.message(chat, limit('five_hour'), 'acc-2')
    collector.message(chat, limit('seven_day'), 'acc-1')

    expect(today()?.ranOutWindows.size).toBe(2)
  })

  it('форк: форки дерева и глубина; отказ правке - правка, развёрнутая на пороге', async () => {
    const { collector, today } = await setup()

    await collector.opened({ ...chat, id: 'f1', depth: 1 }, true)
    await collector.opened({ ...chat, id: 'f2', depth: 2 }, true)
    const ask = (requestId: string, toolName: string) =>
      ({ pending: { kind: 'permission', requestId, toolName } }) as HeldRequest
    const allow = { kind: 'permission', decision: { behavior: 'allow' } } as const

    collector.stopped(chat, [ask('r1', 'Write')])
    collector.decided(chat, [ask('r2', 'Bash')], 'r2', allow)

    expect(today()).toMatchObject({ forks: 2, maxForksInTree: 2, maxDepth: 2 })
    expect(today()).toMatchObject({ permissionsAsked: 2, permissionsDenied: 1, editsRefused: 1 })
  })

  it('минуты идущего хода и самый длинный отрезок разговора', async () => {
    const { collector, today, tick } = await setup()

    collector.prompt(chat, 'go', 0)
    tick(60_000)
    collector.activity(PROJECT, chat.id)
    tick(60_000)
    collector.activity(PROJECT, 'нет-такого')

    expect(today()?.minutes.count()).toBe(3)
    expect(today()).toMatchObject({ longestSession: 2, longestStretch: 2, sessions: 1 })
  })

  it('тикер метит минуты разговоров, где идёт ход', async () => {
    const { ledger, collector, today } = await setup()

    vi.useFakeTimers()
    collector.dispose()

    const ticking = new StatsCollector({
      ledger,
      conversations: () => [chat, { ...chat, id: 'idle', status: 'idle' as const }],
      now: () => START,
    })

    collectors.push(ticking)
    vi.advanceTimersByTime(30_000)
    vi.useRealTimers()

    expect(today()?.minutes.count()).toBe(1)
    expect(today()).toMatchObject({ sessions: 1, longestSession: 1 })
  })

  it('телефон: пара, нажатия, сообщения; смотрящие - по проекту, переподключение не новый', async () => {
    const { ledger, collector, today, tick } = await setup()

    collector.paired()
    collector.phoneAction(PROJECT)
    collector.prompt(chat, 'from the sofa', 0, undefined, true)
    collector.watching(PROJECT, 1)
    // Другой проект смотрят тем временем: это его зритель, а не продолжение чужого визита.
    collector.watching('/work/beta', 1)
    collector.watching(PROJECT, 0)
    tick(60_000)
    collector.watching(PROJECT, 1)

    const beta = ledger.read(
      (book) => book.projects.get(projectKeyOf('/work/beta'))?.days.get('2026-10-19')?.watched,
    )

    expect(ledger.read((book) => book.devicesPaired)).toBe(1)
    expect(beta).toBe(1)
    expect(today()).toMatchObject({ phoneActions: 1, phonePrompts: 1, prompts: 1, watched: 1 })
  })
})
