import { rm, mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { RunSummary, ScenarioRun } from '@shared/claude-scenario-runs'
import type { ScenariosView } from '@shared/claude-scenario-view'
import type { Scenario } from '@shared/claude-scenarios'

import { tickHours, scheduleHour } from './desk-hours'
import { enqueue } from './desk-queue'
import { ScenarioDesk } from './scenario-desk'
import type { FakeScript } from './engine/__fixtures__/fake-cli'
import { settle, FakeCli } from './engine/__fixtures__/fake-cli'

let dir = ''
let desk: ScenarioDesk | null = null
const views: ScenariosView[] = []
const ended: ScenarioRun[] = []
const notified: string[] = []
const opened: string[] = []

/** Голова, которая всё одобряет, и карточка, которая всё делает. */
const script: FakeScript = (said, spec) => {
  if (!spec.briefing.includes('main thread of a scenario')) return { kind: 'say', text: 'Did it.' }
  if (said.includes('# The run you are')) return { kind: 'say', text: '{"ready": true}' }
  if (said.includes('# Card')) return { kind: 'say', text: '{"slots": {}}' }

  return { kind: 'say', text: '{"done": true}' }
}

const scenario = (id: string): Scenario => ({
  version: 1,
  id,
  name: `Scenario ${id}`,
  createdAt: 0,
  updatedAt: 0,
  inputs: [],
  head: {
    briefing: '',
    model: '',
    effort: '',
    permissionMode: 'default',
    onQuestion: 'head',
    retries: 1,
    onGiveUp: 'stop',
  },
  stages: [
    {
      id: 'st',
      title: 'One',
      repeat: 1,
      untilDone: false,
      cards: [
        {
          id: 'c',
          title: 'Card',
          prompt: 'Do it',
          slots: [],
          dod: '',
          after: '',
          model: '',
          effort: '',
          permissionMode: '',
        },
      ],
    },
  ],
  scope: 'project',
})

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'desk-'))
  await mkdir(join(dir, 'project'))
  views.length = 0
  ended.length = 0
  notified.length = 0
  opened.length = 0
  desk = new ScenarioDesk({
    projectPath: join(dir, 'project'),
    dataDir: join(dir, 'data'),
    claudeHome: () => Promise.resolve(join(dir, 'home')),
    cli: () =>
      Promise.resolve({
        binary: 'claude',
        env: {},
        features: {
          manualMode: true,
          allowSkipPermissions: false,
          safeMode: false,
          settingSources: false,
        },
      }),
    isTrusted: () => Promise.resolve(true),
    envFor: (_account, base) => base,
    defaults: () => ({ model: '', effort: '' }),
    settingSources: () => 'all',
    accounts: {
      current: () => '',
      label: () => '',
      candidates: () => [],
      same: (left, right) => left === right,
      noteRefused: () => undefined,
    },
    onView: (view) => views.push(view),
    onLive: (_runs: RunSummary[]) => undefined,
    onRun: (run) => {
      if (run.finishedAt > 0) ended.push(run)
    },
    notify: (title, body) => notified.push(`${title}: ${body}`),
    openTab: (runId) => opened.push(runId),
    spawn: (spec, wires) => new FakeCli(spec, wires, script),
  })
})

afterEach(async () => {
  await desk?.shutdown()
  desk = null
  await rm(dir, { recursive: true, force: true })
})

describe('ScenarioDesk', () => {
  it('starts a run by hand, opens its tab and says when it is finished', async () => {
    const scenarioDesk = desk as ScenarioDesk

    await scenarioDesk.store.save(scenario('a'), 'project')

    const started = await scenarioDesk.start('a', 'project', {})

    await settle(80)

    expect(started.ok).toBe(true)
    expect(opened).toHaveLength(1)
    expect(ended[0]?.state).toBe('done')
    expect(notified.some((line) => line.endsWith('finished'))).toBe(true)
    expect((await scenarioDesk.runs.summaries())[0]?.state).toBe('done')
    expect((await scenarioDesk.hidden.all()).size).toBe(2)
  })

  it('refuses a scenario that is not on its shelf', async () => {
    expect(await (desk as ScenarioDesk).start('nope', 'project', {})).toEqual({
      ok: false,
      code: 'scenarioGone',
    })
  })

  it('runs the queue one at a time, the next starting when the first has ended', async () => {
    const scenarioDesk = desk as ScenarioDesk

    await scenarioDesk.store.save(scenario('a'), 'project')
    await scenarioDesk.store.save(scenario('b'), 'project')
    await enqueue(scenarioDesk, { id: 'a', scope: 'project', inputs: {}, afterSuccess: true })
    await enqueue(scenarioDesk, { id: 'b', scope: 'project', inputs: {}, afterSuccess: true })
    await settle(200)

    expect(ended.map((run) => run.scenarioId)).toEqual(['a', 'b'])
    expect(opened).toHaveLength(0)
    expect((await scenarioDesk.queue.stored())?.waiting).toEqual([])
  })

  it('starts a scheduled run at its hour and removes a one-off that ran', async () => {
    const scenarioDesk = desk as ScenarioDesk

    await scenarioDesk.store.save(scenario('a'), 'project')
    await scheduleHour(scenarioDesk, {
      scenarioId: 'a',
      scope: 'project',
      scheduleId: '',
      at: 0,
      repeat: 'once',
      weekday: 1,
      inputs: {},
    })

    const [hour] = (await scenarioDesk.schedules.stored()) ?? []

    await scenarioDesk.schedules.put({
      ...(hour as NonNullable<typeof hour>),
      nextAt: Date.now() - 1000,
    })
    await tickHours(scenarioDesk)
    await settle(80)

    expect(ended.map((run) => run.runFrom)).toEqual([hour?.id])
    expect(await scenarioDesk.schedules.stored()).toEqual([])
  })
})
