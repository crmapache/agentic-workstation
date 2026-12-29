import { it, vi, expect, describe, afterEach } from 'vitest'

import type { ScenarioRun } from '@shared/scenario-runs'
import type { Scenario, ScenarioStage } from '@shared/scenarios'

import type { EngineHost } from './engine-core'
import { TICK_MS } from './engine-core'
import { TAKE_OVER_BRIEFING } from './head-talk'
import { ScenarioEngine } from './scenario-engine'
import type { FakeScript } from './__fixtures__/fake-cli'
import { settle, FakeCli } from './__fixtures__/fake-cli'

const card = (id: string, prompt: string, slots: string[] = []) => ({
  id,
  title: `Card ${id}`,
  prompt,
  slots: slots.map((name) => ({ id: name, name, description: `the ${name}` })),
  dod: 'it says done',
  after: '',
  model: '',
  effort: '',
  permissionMode: '',
})

const stage = (
  id: string,
  cards: ReturnType<typeof card>[],
  extra: Partial<ScenarioStage> = {},
) => ({
  id,
  title: `Stage ${id}`,
  repeat: 1,
  untilDone: false,
  cards,
  ...extra,
})

const scenarioOf = (stages: ScenarioStage[], head: Partial<Scenario['head']> = {}): Scenario => ({
  version: 1,
  id: 'sc1',
  name: 'Review',
  createdAt: 1,
  updatedAt: 1,
  inputs: [{ id: 'i', name: 'branch', label: 'Branch', placeholder: '', required: true }],
  head: {
    briefing: 'Keep it tidy.',
    provider: 'claude',
    model: '',
    effort: '',
    permissionMode: 'acceptEdits',
    onQuestion: 'head',
    retries: 2,
    onGiveUp: 'stop',
    ...head,
  },
  stages,
  scope: 'project',
})

const runOf = (scenario: Scenario): ScenarioRun => ({
  id: 'run1',
  projectPath: '/project',
  cwd: '/project',
  provider: 'claude',
  queueId: 'q1',
  itemId: 'i1',
  scenarioId: scenario.id,
  scenarioName: scenario.name,
  scope: 'project',
  snapshot: scenario,
  startedAt: Date.now(),
  finishedAt: 0,
  state: 'starting',
  runFrom: '',
  inputs: { branch: 'feature/x' },
  total: 0,
  headConversationId: '',
  steps: [],
  notes: [],
  question: null,
  failure: '',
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
  origin: 'ide',
})

/** Голова, которая всё одобряет: готова, слоты по описанию, карточка сделана. */
const agreeableHead: FakeScript = (said) => {
  if (said.includes('# The run you are the main thread of'))
    return { kind: 'say', text: 'Read it.\n```json\n{"ready": true}\n```' }
  if (said.includes('its list'))
    return {
      kind: 'say',
      text: 'Two of them. {"items": [{"label": "A", "value": "a.ts"}, "b.ts"]}',
    }
  if (said.includes('# Card'))
    return { kind: 'say', text: 'Handing it over. {"slots": {"findings": "notes.md"}}' }
  if (said.startsWith('The card’s turn'))
    return { kind: 'say', text: 'Done. {"done": true, "reason": "ok", "handoff": "x"}' }
  if (said.includes('is finished, and this stage runs again'))
    return { kind: 'say', text: '{"again": false}' }
  if (said.includes('stopped and is waiting'))
    return { kind: 'say', text: 'Fine. {"allow": true, "answer": ""}' }

  return { kind: 'say', text: 'Noted. {}' }
}

const workingCard: FakeScript = () => ({ kind: 'say', text: 'I did the work: wrote notes.md.' })

type Harness = {
  engine: ScenarioEngine
  runs: ScenarioRun[]
  ended: ScenarioRun[]
  fakes: FakeCli[]
  asked: string[]
}

/** Аккаунты подделки: выбранный в панели, общие с вкладками отказы лимита, кого не поднять. */
type FakeAccounts = { current: string; refused: Map<string, number>; broken: Set<string> }

const harness = (
  scenario: Scenario,
  head: FakeScript,
  cardScript: FakeScript,
  onDisk = true,
  accounts: FakeAccounts = { current: '', refused: new Map(), broken: new Set() },
): Harness => {
  const fakes: FakeCli[] = []
  const runs: ScenarioRun[] = []
  const ended: ScenarioRun[] = []
  const asked: string[] = []
  let session = 0
  const host: EngineHost = {
    projectPath: '/tmp/project',
    spawn: (spec, wires) => {
      if (accounts.broken.has(spec.accountId)) return null

      const fake = new FakeCli(
        spec,
        wires,
        spec.briefing.includes('main thread of a scenario') ? head : cardScript,
      )

      fakes.push(fake)

      return fake
    },
    onDisk: () => onDisk,
    transcriptPath: (id) => `/tmp/${id}.jsonl`,
    newSessionId: () => `00000000-0000-4000-8000-${String((session += 1)).padStart(12, '0')}`,
    defaults: () => ({ model: '', effort: '' }),
    accounts: {
      current: () => accounts.current,
      label: (id) => id,
      refusedUntil: (id, now) => {
        const until = accounts.refused.get(id) ?? null

        return until !== null && until > now ? until : null
      },
      same: (left, right) => left === right,
      noteRefused: (id, until) => accounts.refused.set(id, until),
    },
    onChange: (run) => runs.push(run),
    onFinished: (run) => ended.push(run),
    notify: (body) => asked.push(body),
    noteConversation: () => undefined,
  }

  return {
    engine: new ScenarioEngine(runOf(scenario), accounts.current, host),
    runs,
    ended,
    fakes,
    asked,
  }
}

let current: Harness | null = null

afterEach(() => {
  current?.engine.stop()
  current = null
})

describe('ScenarioEngine', () => {
  it('walks every card and ends done, the head’s words in the timeline', async () => {
    const scenario = scenarioOf([
      stage('s1', [
        card('a', 'Look at {{branch}}'),
        card('b', 'Write to [[findings]]', ['findings']),
      ]),
    ])

    current = harness(scenario, agreeableHead, workingCard)
    current.engine.begin()
    await settle(80)

    const [done] = current.ended

    expect(done?.state).toBe('done')
    expect(done?.steps.map((step) => step.state)).toEqual(['done', 'done'])
    expect(done?.steps[1]?.prompt).toBe('Write to notes.md')
    expect(done?.steps[0]?.prompt).toBe('Look at feature/x')
    expect(done?.notes.some((note) => note.text === 'Read it.')).toBe(true)
    expect(done?.cost).toBeGreaterThan(0)
    expect(done?.tokens).toBeGreaterThan(0)
  })

  it('stands on a question for a person and goes on once answered', async () => {
    const scenario = scenarioOf([stage('s1', [card('a', 'Run it')])], { onQuestion: 'stop' })
    const asking: FakeScript = () => ({
      kind: 'ask',
      tool: 'Bash',
      input: { command: 'rm -rf build' },
      then: 'Removed it.',
    })

    current = harness(scenario, agreeableHead, asking)
    current.engine.begin()
    await settle(60)

    expect(current.engine.run.state).toBe('blocked')
    expect(current.engine.run.question?.title).toBe('rm -rf build')
    expect(current.engine.run.question?.truncated).toBe(false)
    expect(current.asked).toHaveLength(1)

    current.engine.answer(true, '')
    await settle(60)

    expect(current.ended[0]?.state).toBe('done')
  })

  it('an answer from a stale screen does not land on the question standing now', async () => {
    const scenario = scenarioOf([stage('s1', [card('a', 'Run it')])], { onQuestion: 'stop' })
    const asking: FakeScript = () => ({
      kind: 'ask',
      tool: 'Bash',
      input: { command: `echo\n${'x'.repeat(3000)}`, timeout: 5000 },
      then: 'Done.',
    })

    current = harness(scenario, agreeableHead, asking)
    current.engine.begin()
    await settle(60)

    const question = current.engine.run.question

    // The person gets the whole call as lines, not the head's short JSON (ADR 0307).
    expect(question?.detail).toBe(`echo\n${'x'.repeat(3000)}\n\ntimeout: 5000`)
    expect(question?.truncated).toBe(false)
    expect(current.engine.answer(true, '', { stepKey: 'other', askedAt: 1 })).toBe(false)
    expect(current.engine.run.state).toBe('blocked')

    const asked = { stepKey: question?.stepKey ?? '', askedAt: question?.askedAt ?? 0 }

    expect(current.engine.answer(true, '', asked)).toBe(true)
    // The same screen answering twice: the question is gone.
    expect(current.engine.answer(true, '', asked)).toBe(false)
    await settle(60)

    expect(current.ended[0]?.state).toBe('done')
  })

  it('sends a card back when the head asks for another go', async () => {
    let verdicts = 0
    const pickyHead: FakeScript = (said, spec) => {
      if (said.startsWith('The card’s turn')) {
        verdicts += 1

        return verdicts === 1
          ? { kind: 'say', text: '{"retry": "Add the tests."}' }
          : { kind: 'say', text: '{"done": true}' }
      }

      return agreeableHead(said, spec)
    }

    current = harness(scenarioOf([stage('s1', [card('a', 'Do it')])]), pickyHead, workingCard)
    current.engine.begin()
    await settle(80)

    expect(current.ended[0]?.state).toBe('done')
    expect(current.ended[0]?.steps[0]?.nudges).toEqual(['Add the tests.'])
  })

  it('writes a stage out as one pass per item of the head’s list', async () => {
    const listed = stage('s1', [card('a', 'Fix [[item]]')], {
      each: { name: 'item', description: 'the files' },
    })

    current = harness(scenarioOf([listed]), agreeableHead, workingCard)
    current.engine.begin()
    await settle(100)

    const steps = current.ended[0]?.steps ?? []

    expect(steps.map((step) => step.item?.value)).toEqual(['a.ts', 'b.ts'])
    expect(steps.map((step) => step.prompt)).toEqual(['Fix a.ts', 'Fix b.ts'])
    expect(current.ended[0]?.state).toBe('done')
  })

  it('ends the run when the head gives a card up', async () => {
    const strictHead: FakeScript = (said, spec) =>
      said.startsWith('The card’s turn')
        ? { kind: 'say', text: '{"done": false, "reason": "no tests"}' }
        : agreeableHead(said, spec)

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it'), card('b', 'Then this')])]),
      strictHead,
      workingCard,
    )
    current.engine.begin()
    await settle(80)

    const [run] = current.ended

    expect(run?.state).toBe('failed')
    expect(run?.failure).toBe('undone')
    expect(run?.steps.map((step) => step.state)).toEqual(['failed', 'skipped'])
  })

  it('refuses the head anything that writes', async () => {
    const curiousHead: FakeScript = (said, spec) =>
      said.includes('# The run you are the main thread of')
        ? { kind: 'ask', tool: 'Write', input: { file_path: 'x' }, then: '{"ready": true}' }
        : agreeableHead(said, spec)

    current = harness(scenarioOf([stage('s1', [card('a', 'Do it')])]), curiousHead, workingCard)
    current.engine.begin()
    await settle(80)

    const head = current.fakes[0]

    expect(head?.answers[0]?.response['behavior']).toBe('deny')
    expect(current.ended[0]?.state).toBe('done')
  })

  it('stops, and picks the run up again from the card it was cut on', async () => {
    let hold = true
    const slowCard: FakeScript = () =>
      hold ? { kind: 'silent' } : { kind: 'say', text: 'Finished.' }

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it'), card('b', 'Then')])]),
      agreeableHead,
      slowCard,
    )
    current.engine.begin()
    await settle(60)
    current.engine.stop()
    await settle(10)

    const stopped = current.ended[0]

    expect(stopped?.state).toBe('stopped')
    expect(stopped?.steps[0]?.state).toBe('failed')

    hold = false

    const again = harness(stopped?.snapshot ?? scenarioOf([]), agreeableHead, slowCard)
    const picked = new ScenarioEngine(stopped as ScenarioRun, '', {
      ...(again.engine as unknown as { e: { host: EngineHost } }).e.host,
    })

    current = { ...again, engine: picked }
    picked.carryOn()
    await settle(80)

    expect(again.ended[0]?.state).toBe('done')
    expect(again.ended[0]?.steps.map((step) => step.state)).toEqual(['done', 'done'])
  })
})

describe('ScenarioEngine, a head finishing a card itself', () => {
  const MINUTE = 60 * 1000
  const HOUR = 60 * MINUTE

  afterEach(() => {
    vi.useRealTimers()
  })

  /** Карточка молчит до своих трёх часов, голова забирает её и работает, пока тест не отпустит. */
  const takenOver = async () => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'],
    })

    let finish = () => undefined as void
    const work = new Promise<void>((resolve) => {
      finish = resolve
    })
    const finishingHead: FakeScript = (said, spec) =>
      said.includes('# You are finishing this card yourself')
        ? {
            kind: 'after',
            work: () => work,
            text: 'Finished it. {"done": true, "reason": "ok", "handoff": "x"}',
          }
        : agreeableHead(said, spec)

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])], { onGiveUp: 'head' }),
      finishingHead,
      () => ({ kind: 'silent' }),
    )
    current.engine.begin()
    await settle(60)
    await vi.advanceTimersByTimeAsync(3 * HOUR + TICK_MS)
    await settle(60)

    const head = current.fakes.findLast((fake) => fake.spec.briefing === TAKE_OVER_BRIEFING)

    expect(current.engine.run.steps[0]?.takeOver).toContain('3 hours')

    return { head, finish, harnessed: current }
  }

  /** Голова работает: строка каждые десять минут, пока прогон идёт или не прошло minutes. */
  const working = async (head: FakeCli | undefined, run: Harness, minutes: number) => {
    let passed = 0

    while (passed < minutes && run.ended.length === 0) {
      head?.pulse()
      await vi.advanceTimersByTimeAsync(10 * MINUTE)
      passed += 10
    }

    return passed
  }

  it('does not stop a head that keeps working past three hours, and takes its verdict', async () => {
    const { head, finish, harnessed } = await takenOver()

    await working(head, harnessed, 4 * 60)

    expect(harnessed.ended).toHaveLength(0)

    finish()
    await settle(80)

    expect(harnessed.ended[0]?.state).toBe('done')
    expect(harnessed.ended[0]?.steps[0]?.verdict).toBe('done')
  })

  it('ends the run once the head’s process is silent for half an hour', async () => {
    const { head, harnessed } = await takenOver()

    await working(head, harnessed, 60)
    head?.pulse()
    await vi.advanceTimersByTimeAsync(29 * MINUTE)

    expect(harnessed.ended).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(2 * MINUTE)

    expect(harnessed.ended[0]?.failure).toBe('headSilent')
    expect(harnessed.ended[0]?.error).toContain('went silent')
  })

  it('ends a head that talks on and never finishes after six hours', async () => {
    const { head, harnessed } = await takenOver()
    const passed = await working(head, harnessed, 8 * 60)

    expect(passed).toBeGreaterThanOrEqual(6 * 60)
    expect(passed).toBeLessThanOrEqual(6 * 60 + 10)
    expect(harnessed.ended[0]?.failure).toBe('tooLong')
  })
})

describe('ScenarioEngine, the computer asleep', () => {
  const MINUTE = 60 * 1000
  const HOUR = 60 * MINUTE

  afterEach(() => {
    vi.useRealTimers()
  })

  /** Прогон за работой: карточка молчит, пока тест не решит иначе. */
  const atWork = async ({
    head = agreeableHead,
    card: cardScript = () => ({ kind: 'silent' }),
    onQuestion = 'head',
  }: {
    head?: FakeScript
    card?: FakeScript
    onQuestion?: Scenario['head']['onQuestion']
  } = {}) => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'],
    })
    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])], { onGiveUp: 'head', onQuestion }),
      head,
      cardScript,
    )
    current.engine.begin()
    await settle(60)

    return current
  }

  /** Время работы идущего прогона или его шага - как его считают часы окна. */
  const workedOf = (one: { startedAt: number; rested: number } | undefined) =>
    one ? Date.now() - one.startedAt - one.rested : -1

  /** Часы ушли вперёд, а таймеры стояли - так сон видит процесс. */
  const sleepFor = async (ms: number) => {
    vi.setSystemTime(Date.now() + ms)
    await vi.advanceTimersByTimeAsync(TICK_MS)
  }

  it('leaves the sleep out of the time of the run and of the card', async () => {
    const { engine } = await atWork()

    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    await sleepFor(5 * HOUR)
    await vi.advanceTimersByTimeAsync(10 * MINUTE)

    const worked = workedOf(engine.run)

    expect(worked).toBeGreaterThanOrEqual(20 * MINUTE)
    expect(worked).toBeLessThanOrEqual(21 * MINUTE)
    expect(workedOf(engine.run.steps[0])).toBe(worked)
  })

  it('does not take a card over for hours the computer slept', async () => {
    const { engine } = await atWork()

    await vi.advanceTimersByTimeAsync(HOUR)
    await sleepFor(5 * HOUR)
    await vi.advanceTimersByTimeAsync(HOUR)

    expect(engine.run.steps[0]).toMatchObject({ state: 'running', takeOver: '' })

    await vi.advanceTimersByTimeAsync(HOUR + MINUTE)

    expect(engine.run.steps[0]?.takeOver).toContain('3 hours')
  })

  it('gives the main thread its half an hour awake to answer', async () => {
    const { ended } = await atWork({ head: () => ({ kind: 'silent' }) })

    await vi.advanceTimersByTimeAsync(10 * MINUTE)
    await sleepFor(5 * HOUR)
    await vi.advanceTimersByTimeAsync(15 * MINUTE)

    expect(ended).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(10 * MINUTE)

    expect(ended[0]?.failure).toBe('headSilent')
  })

  it('counts sleep on a question once - as the question', async () => {
    const { engine } = await atWork({
      card: () => ({ kind: 'ask', tool: 'Bash', input: { command: 'ls' }, then: 'Done.' }),
      onQuestion: 'stop',
    })
    const before = workedOf(engine.run)

    expect(engine.run.state).toBe('blocked')

    await sleepFor(5 * HOUR)

    expect(engine.run.rested).toBe(0)

    engine.answer(true, '')

    expect(engine.run.rested).toBe(5 * HOUR + TICK_MS)
    expect(workedOf(engine.run)).toBe(before)
  })
})

describe('ScenarioEngine, the account of the run', () => {
  const MINUTE = 60 * 1000
  const HOUR = 60 * MINUTE

  afterEach(() => {
    vi.useRealTimers()
  })

  const accountsOf = (current: string, refused: [string, number][] = []): FakeAccounts => ({
    current,
    refused: new Map(refused),
    broken: new Set(),
  })

  const cardsOn = (run: Harness, account: string) =>
    run.fakes
      .filter((fake) => fake.spec.accountId === account && fake.spec.briefing !== '')
      .filter((fake) => !fake.spec.briefing.includes('main thread of a scenario'))

  /** Решение после отказа - вне потока процесса, нулевым таймером: дать ему сработать. */
  const decided = async () => {
    await new Promise((resolve) => setTimeout(resolve, 5))
    await settle(20)
  }

  const moves = (run: ScenarioRun) => run.notes.flatMap((note) => (note.move ? [note.move] : []))

  /** Карточка работает молча на одном аккаунте и кончает на другом. */
  const busyOn =
    (busy: string): FakeScript =>
    (_said, spec) =>
      spec.accountId === busy ? { kind: 'silent' } : { kind: 'say', text: 'Finished.' }

  it('moves a card at work to the account the person chose and carries it on there', async () => {
    const accounts = accountsOf('a')

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      busyOn('a'),
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)

    expect(current.engine.run.steps[0]?.state).toBe('running')

    accounts.current = 'b'
    current.engine.follow()
    await settle(80)

    const [first] = cardsOn(current, 'a')
    const [moved] = cardsOn(current, 'b')

    expect(current.ended[0]?.state).toBe('done')
    // Тот же разговор карточки, поднятый на новом аккаунте, и слово «продолжай».
    expect(moved?.spec.sessionId).toBe(first?.spec.sessionId)
    expect(moved?.spec.resume).toBe(true)
    expect(moved?.heard[0]).toContain('Carry on from where you stopped')
    expect(moves(current.ended[0] as ScenarioRun)).toEqual([
      expect.objectContaining({ reason: 'choice', to: 'b', waits: false }),
    ])
  })

  it('moves a paused run too, and it stays paused until the person resumes it', async () => {
    const accounts = accountsOf('a')

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      busyOn('a'),
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)
    current.engine.pause()
    await settle(20)
    accounts.current = 'b'
    current.engine.follow()
    await settle(40)

    expect(current.engine.run.state).toBe('paused')
    expect(cardsOn(current, 'b')).toHaveLength(0)

    current.engine.resume()
    await settle(80)

    expect(cardsOn(current, 'b')[0]?.heard[0]).toContain('Carry on from where you stopped')
    expect(current.ended[0]?.state).toBe('done')
  })

  it('waits out a limit on the chosen account and goes on by itself after the reset', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    })

    const accounts = accountsOf('a')
    let refusals = 0
    const limitedOnce: FakeScript = () => {
      refusals += 1

      return refusals === 1 ? { kind: 'refuseLimit' } : { kind: 'say', text: 'Finished.' }
    }

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      limitedOnce,
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)
    await vi.advanceTimersByTimeAsync(0)
    await settle(20)

    const limit = current.engine.run.limit

    expect(current.engine.run.state).toBe('paused')
    expect(limit?.account).toBe('a')
    // Отказ виден и вкладкам: память отказов общая.
    expect(accounts.refused.get('a')).toBeGreaterThan(Date.now())

    await vi.advanceTimersByTimeAsync(15 * MINUTE)
    await settle(40)

    expect(current.ended).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(MINUTE)
    await settle(80)

    expect(current.ended[0]?.state).toBe('done')
    expect(cardsOn(current, 'a').at(-1)?.heard[0]).toContain('Carry on from where you stopped')
    expect(moves(current.ended[0] as ScenarioRun)).toEqual([
      expect.objectContaining({ reason: 'limit', from: 'a', waits: true }),
    ])
  })

  it('goes on at once on another account the person picks while it waits out a limit', async () => {
    const accounts = accountsOf('a')
    const limitedOnA: FakeScript = (_said, spec) =>
      spec.accountId === 'a' ? { kind: 'refuseLimit' } : { kind: 'say', text: 'Finished.' }

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      limitedOnA,
      true,
      accounts,
    )
    current.engine.begin()
    await settle(80)
    await decided()

    expect(current.engine.run.limit?.account).toBe('a')

    accounts.current = 'b'
    current.engine.follow()
    await settle(80)

    expect(current.ended[0]?.state).toBe('done')
    expect(current.ended[0]?.limit).toBeNull()
    expect(cardsOn(current, 'b')[0]?.heard[0]).toContain('Carry on from where you stopped')
  })

  it('does not knock on a chosen account the limit refused, and goes on there after its reset', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    })

    const accounts = accountsOf('a', [['b', Date.now() + HOUR]])

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      busyOn('a'),
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)
    accounts.current = 'b'
    current.engine.follow()
    await settle(40)

    expect(current.engine.run.state).toBe('paused')
    expect(current.engine.run.limit?.account).toBe('b')
    expect(cardsOn(current, 'b')).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(HOUR + MINUTE)
    await settle(80)

    expect(current.ended[0]?.state).toBe('done')
    expect(cardsOn(current, 'b')[0]?.heard[0]).toContain('Carry on from where you stopped')
  })

  it('waits for a sign-in instead of failing on an account that is signed out', async () => {
    const accounts = accountsOf('a')
    let signedIn = false
    const cards: FakeScript = (said, spec) => {
      if (spec.accountId === 'a') return { kind: 'silent' }

      return signedIn ? { kind: 'say', text: 'Finished.' } : { kind: 'signedOut' }
    }

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      cards,
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)
    accounts.current = 'b'
    current.engine.follow()
    await settle(60)
    await decided()

    expect(current.ended).toHaveLength(0)
    expect(current.engine.run.limit).toEqual(
      expect.objectContaining({ account: 'b', reason: 'unfit' }),
    )

    // Вход заново на том же аккаунте панель рассылает сменой аккаунта в работе.
    signedIn = true
    current.engine.follow()
    await settle(80)

    expect(current.ended[0]?.state).toBe('done')
  })

  it('a second switch while the processes change does not knock on an account the limit refused', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    })

    const accounts = accountsOf('a', [['c', Date.now() + HOUR]])
    // Голова отвечает человеку и молчит: её ход держит смену процессов до восьми секунд.
    const talkingHead: FakeScript = (said, spec) =>
      said.includes('has written to you') ? { kind: 'silent' } : agreeableHead(said, spec)

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      talkingHead,
      busyOn('a'),
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)
    current.engine.tell('How is it going?', [], null)
    await settle(20)
    accounts.current = 'b'
    current.engine.follow()
    await settle(20)
    accounts.current = 'c'
    current.engine.follow()
    await vi.advanceTimersByTimeAsync(10_000)
    await settle(40)

    expect(current.engine.run.state).toBe('paused')
    expect(current.engine.run.limit?.account).toBe('c')
    expect(current.fakes.filter((fake) => fake.spec.accountId === 'c')).toHaveLength(0)
  })

  it('leaves nothing at work on the old account while it waits for the chosen one', async () => {
    const accounts = accountsOf('a', [['b', Date.now() + HOUR]])
    const asking: FakeScript = () => ({
      kind: 'ask',
      tool: 'Bash',
      input: { command: 'rm -rf build' },
      then: 'Removed it.',
    })

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Run it')])], { onQuestion: 'stop' }),
      agreeableHead,
      asking,
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)

    expect(current.engine.run.state).toBe('blocked')

    const [onA] = cardsOn(current, 'a')

    accounts.current = 'b'
    current.engine.follow()
    await settle(40)

    // Вопрос умер с процессом на покинутом аккаунте: ответить на него больше нечем.
    expect(current.engine.run.question).toBeNull()
    expect(current.engine.answer(true, '')).toBe(false)
    expect(onA?.answers).toHaveLength(0)
    expect(onA?.isAlive).toBe(false)
    expect(current.engine.run.limit?.account).toBe('b')
  })

  it('goes back at once to an account the tabs found answering again', async () => {
    const accounts = accountsOf('a')
    let limited = true
    const cards: FakeScript = (_said, spec) => {
      if (spec.accountId === 'b') return { kind: 'silent' }
      if (!limited) return { kind: 'say', text: 'Finished.' }

      limited = false

      return { kind: 'refuseLimit' }
    }

    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      cards,
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)
    await decided()

    expect(current.engine.run.limit?.account).toBe('a')

    accounts.current = 'b'
    current.engine.follow()
    await settle(40)
    // Вкладка на 'a' ответила: общий отказ снят раньше названного сброса.
    accounts.refused.delete('a')
    accounts.current = 'a'
    current.engine.follow()
    await settle(80)

    expect(current.ended[0]?.state).toBe('done')
    expect(cardsOn(current, 'a').at(-1)?.heard[0]).toContain('Carry on from where you stopped')
  })

  it('waits instead of failing when the chosen account cannot raise the run', async () => {
    const accounts = accountsOf('a')

    accounts.broken.add('c')
    current = harness(
      scenarioOf([stage('s1', [card('a', 'Do it')])]),
      agreeableHead,
      busyOn('a'),
      true,
      accounts,
    )
    current.engine.begin()
    await settle(60)
    accounts.current = 'c'
    current.engine.follow()
    await settle(60)
    await decided()

    expect(current.ended).toHaveLength(0)
    expect(current.engine.run.limit).toEqual(
      expect.objectContaining({ account: 'c', reason: 'unfit' }),
    )

    accounts.current = 'b'
    current.engine.follow()
    await settle(80)

    expect(current.ended[0]?.state).toBe('done')
  })
})
