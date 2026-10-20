import { rm, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ScenarioQueued, ScenarioSchedule } from '@shared/claude-scenarios'

import { HiddenBook } from './hidden-book'
import { LockedFile } from './locked-file'
import { letGo, stepQueue, keepQueued, putInQueue, EMPTY_QUEUE, removeQueued } from './queue-rules'
import { QueueStore } from './queue-store'
import { RunStore } from './run-store'
import { abandoned } from './run-summary'
import { ScenarioStore } from './scenario-store'
import { armed, isDue, nextDue, settled, isMissed } from './schedule-clock'
import { ScheduleStore } from './schedule-store'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'scenarios-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const entry = (id: string, afterSuccess = true): ScenarioQueued => ({
  id,
  scenarioId: `s-${id}`,
  scope: 'project',
  scenarioName: id,
  inputs: {},
  afterSuccess,
  addedAt: 0,
  failure: '',
})

describe('queue rules', () => {
  it('starts the first entry over an idle working copy, giving it the run id', () => {
    const move = stepQueue(
      { ...EMPTY_QUEUE, waiting: [entry('a'), entry('b')] },
      { outcome: 'none', going: [] },
      'r1',
      5,
    )

    expect(move.kind).toBe('start')
    expect(move.kind === 'start' && move.queue.runId).toBe('r1')
    expect(move.kind === 'start' && move.queue.waiting.map((one) => one.id)).toEqual(['b'])
  })

  it('stops on a failure an entry waits to succeed, and lets one that does not care go on', () => {
    const queue = { ...EMPTY_QUEUE, runId: 'r1', runName: 'a', waiting: [entry('b')] }

    expect(stepQueue(queue, { outcome: 'failed', going: [] }, 'r2', 5).kind).toBe('hold')
    expect(
      stepQueue(
        { ...queue, waiting: [entry('b', false)] },
        { outcome: 'failed', going: [] },
        'r2',
        5,
      ).kind,
    ).toBe('start')
  })

  it('stands behind a run started by hand rather than beside it', () => {
    const move = stepQueue(
      { ...EMPTY_QUEUE, waiting: [entry('a')] },
      { outcome: 'none', going: [{ id: 'x', name: 'manual', startedAt: 1 }] },
      'r1',
      5,
    )

    expect(move.kind === 'follow' && move.queue.runId).toBe('x')
  })

  it('takes the stop back when the run it stood on goes again, and forgets it on go on', () => {
    const held = {
      ...EMPTY_QUEUE,
      runId: 'r1',
      held: true,
      heldWhy: 'failed',
      waiting: [entry('b')],
    }

    expect(stepQueue(held, { outcome: 'going', going: [] }, 'r2', 5).kind).toBe('follow')
    expect(letGo(held).runId).toBe('')
  })

  it('starts the queue afresh under an entry put on an empty queue behind an old ending', () => {
    const queue = putInQueue(
      { ...EMPTY_QUEUE, runId: 'old', held: true },
      entry('a'),
      'stopped',
      100_000,
    )

    expect(queue.runId).toBe('')
    expect(queue.held).toBe(false)
    expect(removeQueued({ ...queue, held: true }, 'a').held).toBe(false)
  })

  it('drops entries of deleted scenarios, not of a shelf that could not be read', () => {
    const queue = { ...EMPTY_QUEUE, waiting: [entry('a')] }

    expect(keepQueued(queue, [], []).waiting).toEqual([])
    expect(keepQueued(queue, null, []).waiting).toHaveLength(1)
  })
})

describe('schedule clock', () => {
  const hour = (extra: Partial<ScenarioSchedule> = {}): ScenarioSchedule => ({
    id: 'h',
    scenarioId: 's',
    scope: 'project',
    at: 9 * 60,
    repeat: 'daily',
    weekday: 1,
    inputs: {},
    nextAt: 0,
    lastAt: 0,
    missedAt: 0,
    ...extra,
  })

  it('finds the next nine o’clock, skipping weekends for weekdays', () => {
    const saturday = new Date(2026, 9, 17, 10, 0).getTime()
    const monday = new Date(2026, 9, 19, 9, 0).getTime()

    expect(nextDue(hour({ repeat: 'weekdays' }), saturday)).toBe(monday)
    expect(new Date(nextDue(hour({ repeat: 'weekly', weekday: 3 }), saturday)).getDay()).toBe(3)
  })

  it('takes an hour within its grace and calls an older one missed', () => {
    expect(isDue(hour({ nextAt: 1000 }), 1000 + 60_000)).toBe(true)
    expect(isMissed(hour({ nextAt: 1000 }), 1000 + 6 * 60_000)).toBe(true)
  })

  it('removes a one-off that ran and keeps one that was refused, saying it was missed', () => {
    const once = hour({ repeat: 'once', nextAt: 1000 })

    expect(armed(once, 1000).nextAt).toBe(0)
    expect(settled(once, 1000, 1000, true)).toBeNull()
    expect(settled(once, 1000, 1000, false)?.missedAt).toBe(1000)
  })

  it('claims an hour in the file once: a second look at the same hour gets nothing', async () => {
    const store = new ScheduleStore(new LockedFile(join(dir, 'hours.json')))

    await store.put(hour({ id: '', nextAt: 1000 }))

    const [stored] = (await store.stored()) ?? []
    const id = stored?.id ?? ''

    expect(await store.claim(id, 1000, armed(stored as ScenarioSchedule, 1000))).not.toBeNull()
    expect(await store.claim(id, 1000, armed(stored as ScenarioSchedule, 1000))).toBeNull()
  })

  it('does not take an unreadable file for an empty one', async () => {
    await writeFile(join(dir, 'hours.json'), 'not json')

    const store = new ScheduleStore(new LockedFile(join(dir, 'hours.json')))

    expect(await store.stored()).toBeNull()
    expect(await store.put(hour())).toBe(false)
  })
})

describe('stores on disk', () => {
  it('claims the next turn of the queue in the file', async () => {
    const store = new QueueStore(new LockedFile(join(dir, 'queue.json')))

    await store.edit((queue) => ({ ...queue, waiting: [entry('a')] }))

    const move = await store.claimNext(
      () => Promise.resolve({ outcome: 'none', going: [] }),
      'r1',
      5,
    )

    expect(move.kind).toBe('start')
    expect((await store.stored())?.runId).toBe('r1')
  })

  it('moves a scenario between shelves as it lies and keeps the order beside it', async () => {
    const project = join(dir, 'project')
    const home = join(dir, 'home')

    await mkdir(project)

    const store = new ScenarioStore(project, () => Promise.resolve(home))
    const one = await store.save({ ...(await blank()), id: 'one', name: 'One' }, 'project')
    const two = await store.save({ ...(await blank()), id: 'two', name: 'Two' }, 'project')

    expect(one && two).toBeTruthy()
    expect(await store.place('two', 'project', 'project', 'one')).toBeNull()
    expect((await store.shelf('project'))?.map((scenario) => scenario.id)).toEqual(['two', 'one'])
    expect(await store.place('one', 'project', 'user', '')).toBeNull()
    expect((await store.shelf('user'))?.map((scenario) => scenario.scope)).toEqual(['user'])
    expect(
      JSON.parse(await readFile(join(home, 'scenarios', 'one.json'), 'utf8')),
    ).not.toHaveProperty('scope')
  })

  it('closes an abandoned run at its last write, not at the next start', async () => {
    const runs = new RunStore(join(dir, 'runs'))
    const record = {
      ...(await runRecord()),
      state: 'running' as const,
      writtenAt: 500,
      startedAt: 100,
    }

    expect(abandoned(record, 10_000).finishedAt).toBe(500)

    await runs.keep(record, 500)
    await runs.repairAbandoned(new Set())

    expect((await runs.read('r1'))?.state).toBe('failed')
    expect((await runs.summaries()).map((summary) => summary.state)).toEqual(['failed'])
    expect(await runs.conversations()).toEqual(['head'])
  })

  it('fills the book of hidden conversations from past runs once', async () => {
    const book = new HiddenBook(new LockedFile(join(dir, 'book.json')), () =>
      Promise.resolve(['a', 'b']),
    )

    expect([...(await book.all())]).toEqual(['a', 'b'])

    await book.note('c')
    await book.release('a')

    expect([...(await book.all())]).toEqual(['b', 'c'])
  })
})

const blank = async () => {
  const { parseScenario } = await import('./scenario-parse')

  return parseScenario({ stages: [] }, 'project') as NonNullable<ReturnType<typeof parseScenario>>
}

const runRecord = async () => ({
  id: 'r1',
  scenarioId: 's',
  scenarioName: 'S',
  scope: 'project' as const,
  snapshot: await blank(),
  startedAt: 0,
  finishedAt: 0,
  state: 'running' as const,
  runFrom: '',
  inputs: {},
  total: 0,
  headConversationId: 'head',
  steps: [],
  notes: [],
  question: null,
  failure: '' as const,
  error: '',
  cost: 0,
  tokens: 0,
  idle: 0,
  rested: 0,
  restingSince: 0,
  writtenAt: 0,
  starred: false,
  answering: false,
  limit: null,
})
