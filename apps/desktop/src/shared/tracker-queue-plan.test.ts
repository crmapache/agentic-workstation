import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerCardRun } from './tracker'
import { queuePlan } from './tracker-queue-plan'

const run = (queueId: string): TrackerCardRun => ({
  queueId,
  itemId: `item-${queueId}`,
  state: 'waiting',
  sentAt: 1,
})

/** Карточка со сценарием (или без) и теми, кого она ждёт: id - сделанная ли. */
const card = (
  id: string,
  waits: Record<string, boolean> = {},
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
  run: extra.run ?? null,
  autoRunFailure: null,
  autoRunSent: false,
  lock: null,
  blockers: Object.entries(waits).map(([one, done]) => ({
    id: one,
    number: null,
    title: one,
    done,
  })),
  blocked: Object.values(waits).some((done) => !done),
  unblocks: [],
  comments: 0,
  checks: { open: 0, next: null },
})

const ids = (cards: TrackerCard[]) => cards.map((one) => one.id)

describe('порядок отправки в очередь (ADR 0230)', () => {
  it('без ожиданий - порядок доски', () => {
    const plan = queuePlan([card('a'), card('b'), card('c')], null, () => null)

    expect([ids(plan.send), ids(plan.waiting)]).toEqual([['a', 'b', 'c'], []])
  })

  it('ждущая встаёт сразу после той, кого ждёт, остальные - по доске', () => {
    const plan = queuePlan(
      [card('summary', { build: false }), card('build'), card('other')],
      null,
      () => null,
    )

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
      () => null,
    )

    expect([ids(plan.send), ids(plan.waiting)]).toEqual([
      ['free', 'manual'],
      ['after', 'outside', 'chain'],
    ])
  })

  it('та, кого ждут, уже стоит в той же очереди - ждущая уходит за ней, в другую - нет', () => {
    const queued = card('build', {}, { run: run('q1') })
    const lookup = (id: string) => (id === 'build' ? queued : null)
    const waiting = [card('summary', { build: false })]

    expect(ids(queuePlan(waiting, 'q1', lookup).send)).toEqual(['summary'])
    expect(ids(queuePlan(waiting, 'q2', lookup).waiting)).toEqual(['summary'])
    expect(ids(queuePlan(waiting, null, lookup).waiting)).toEqual(['summary'])
  })

  it('обстоятельство (ADR 0274) очередь не сделает: карточка остаётся, пока оно не случилось', () => {
    const held = (done: boolean) => ({
      ...card('merge'),
      obstacles: [{ id: 'o', text: 'ответ Кори', done }],
    })

    expect(ids(queuePlan([held(false), card('b')], null, () => null).waiting)).toEqual(['merge'])
    expect(ids(queuePlan([held(true)], null, () => null).send)).toEqual(['merge'])
  })

  it('две ждут друг друга - обе остаются', () => {
    const plan = queuePlan([card('a', { b: false }), card('b', { a: false })], null, () => null)

    expect(ids(plan.waiting)).toEqual(['a', 'b'])
  })
})
