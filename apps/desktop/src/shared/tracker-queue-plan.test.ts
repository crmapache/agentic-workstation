import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerCardRun } from './tracker'
import { queuePlan, canSendCard } from './tracker-queue-plan'

const run = (queueId: string): TrackerCardRun => ({
  queueId,
  itemId: `item-${queueId}`,
  state: 'waiting',
  sentAt: 1,
})

/** Карточка со сценарием (или без) и теми, кого она ждёт: id - сделанная ли или её очередь. */
const card = (
  id: string,
  waits: Record<string, boolean | string> = {},
  extra: { scenario?: boolean; run?: TrackerCardRun } = {},
): TrackerCard => ({
  id,
  number: null,
  title: id,
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done: false,
  scenario:
    extra.scenario === false
      ? null
      : { scenarioId: 'fix', scope: 'project', provider: null, inputs: {} },
  blockedBy: Object.keys(waits),
  obstacles: [],
  autoRun: false,
  doneAt: null,
  subtasks: [],
  day: null,
  run: extra.run ?? null,
  autoRunFailure: null,
  autoRunSent: false,
  lock: null,
  blockers: Object.entries(waits).map(([one, state]) => ({
    id: one,
    number: null,
    title: one,
    done: state === true,
    queueId: typeof state === 'string' ? state : null,
  })),
  blocked: Object.values(waits).some((state) => state !== true),
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
})

const ids = (cards: TrackerCard[]) => cards.map((one) => one.id)

describe('порядок отправки в очередь (ADR 0230)', () => {
  it('ждут все оставшиеся подзадачи - карточка остаётся на доске; хоть одну можно делать - уходит (ADR 0296)', () => {
    const steps = (waits: string[]) =>
      waits.map((one, index) => ({
        id: `s${index}`,
        text: 'x',
        done: false,
        due: null,
        waits: one,
      }))
    const held = { ...card('held'), subtasks: steps(['Nathan', 'Kory']) }
    const open = { ...card('open'), subtasks: steps(['Nathan', '']) }

    expect(ids(queuePlan([held, open], null).send)).toEqual(['open'])
    expect([canSendCard(held), canSendCard(open)]).toEqual([false, true])
  })

  it('без ожиданий - порядок доски', () => {
    const plan = queuePlan([card('a'), card('b'), card('c')], null)

    expect([ids(plan.send), ids(plan.waiting)]).toEqual([['a', 'b', 'c'], []])
  })

  it('ждущая встаёт сразу после той, кого ждёт, остальные - по доске', () => {
    const plan = queuePlan([card('summary', { build: false }), card('build'), card('other')], null)

    expect(ids(plan.send)).toEqual(['build', 'summary', 'other'])
  })

  it('сделанную ждать незачем; пометку и то, что не уходит, - ждут на доске', () => {
    const plan = queuePlan(
      [
        card('free', { old: true }),
        card('manual', {}, { scenario: false }),
        card('after', { manual: false }),
        card('outside', { elsewhere: false }),
        card('chain', { after: false }),
      ],
      null,
    )

    expect([ids(plan.send), ids(plan.waiting)]).toEqual([
      ['free', 'manual'],
      ['after', 'outside', 'chain'],
    ])
  })

  it('та, кого ждут, уже стоит в той же очереди - ждущая уходит за ней, в другую - нет', () => {
    const waiting = [card('summary', { build: 'q1' })]

    expect(ids(queuePlan(waiting, 'q1').send)).toEqual(['summary'])
    expect(ids(queuePlan(waiting, 'q2').waiting)).toEqual(['summary'])
    expect(ids(queuePlan(waiting, null).waiting)).toEqual(['summary'])
  })

  it('обстоятельство (ADR 0274) очередь не сделает: карточка остаётся, пока оно не случилось', () => {
    const held = (done: boolean) => ({
      ...card('merge'),
      obstacles: [{ id: 'o', text: 'ответ Кори', done }],
    })

    expect(ids(queuePlan([held(false), card('b')], null).waiting)).toEqual(['merge'])
    expect(ids(queuePlan([held(true)], null).send)).toEqual(['merge'])
  })

  it('две ждут друг друга - обе остаются', () => {
    const plan = queuePlan([card('a', { b: false }), card('b', { a: false })], null)

    expect(ids(plan.waiting)).toEqual(['a', 'b'])
  })
})

describe('есть ли куда отправить карточку', () => {
  it('ждущую - когда всё, чего она ждёт, сделано или стоит в одной очереди', () => {
    expect(canSendCard(card('a'))).toBe(true)
    expect(canSendCard(card('a', { old: true, build: 'q1', test: 'q1' }))).toBe(true)
    expect(canSendCard(card('a', { build: false }))).toBe(false)
    expect(canSendCard(card('a', { build: 'q1', review: false }))).toBe(false)
    expect(canSendCard(card('a', { build: 'q1', test: 'q2' }))).toBe(false)
  })

  it('обстоятельство держит и при стоящей в очереди задаче', () => {
    const waiting = card('a', { build: 'q1' })

    expect(
      canSendCard({ ...waiting, obstacles: [{ id: 'o', text: 'ответ Кори', done: false }] }),
    ).toBe(false)
  })

  it('без сценария и уже стоящую в очереди - некуда', () => {
    expect(canSendCard(card('a', {}, { scenario: false }))).toBe(false)
    expect(canSendCard(card('a', {}, { run: run('q1') }))).toBe(false)
  })
})
