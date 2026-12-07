import { it, expect, describe } from 'vitest'

import type { QueueItem, ScenarioQueue } from '@shared/scenario-queues'
import type { RunSummary } from '@shared/scenario-runs'

import {
  goOnOf,
  liveOf,
  roadMood,
  holdWords,
  holdItemOf,
  statusTone,
  queueStatus,
  waitingItems,
  projectQueues,
} from './scenarios-queues.utils'

const item = (id: string, patch: Partial<QueueItem> = {}): QueueItem => ({
  id,
  scenarioId: `scenario-${id}`,
  scope: 'project',
  scenarioName: `Scenario ${id}`,
  inputs: {},
  provider: 'claude',
  addedAt: 0,
  runId: '',
  state: 'waiting',
  refusal: null,
  ...patch,
})

const queue = (id: string, patch: Partial<ScenarioQueue> = {}): ScenarioQueue => ({
  id,
  projectPath: '/work/app',
  name: `Queue ${id}`,
  nameSource: 'ai',
  createdAt: 0,
  activeAt: 0,
  closedAt: 0,
  workdir: { kind: 'project' },
  items: [],
  stopAfterItemId: '',
  hold: null,
  hours: null,
  nap: null,
  turn: null,
  ...patch,
})

const run = (id: string, patch: Partial<RunSummary> = {}): RunSummary => ({
  id,
  projectPath: '/work/app',
  provider: 'claude',
  queueId: '',
  itemId: '',
  scenarioId: 'scenario',
  scenarioName: 'Scenario',
  scope: 'project',
  startedAt: 1000,
  finishedAt: 0,
  state: 'running',
  total: 3,
  done: 1,
  failure: '',
  cost: 0,
  inputs: {},
  tokens: 0,
  idle: 0,
  rested: 0,
  restingSince: 0,
  stageTitle: '',
  at: '',
  asking: '',
  roadmap: [],
  starred: false,
  limit: null,
  origin: 'ide',
  ...patch,
})

describe('живой прогон очереди', () => {
  it('по runId идущего элемента, пока его нет - по очереди', () => {
    const going = queue('q', { items: [item('a', { state: 'running', runId: 'r1' })] })

    expect(liveOf(going, [run('r0', { queueId: 'q' }), run('r1')])?.id).toBe('r1')
    expect(liveOf(going, [run('r0', { queueId: 'q' })])?.id).toBe('r0')
    expect(liveOf(queue('other'), [run('r0', { queueId: 'q' })])).toBeUndefined()
  })
})

describe('состояние очереди', () => {
  const going = queue('q', { items: [item('a', { state: 'running', runId: 'r' })] })

  it('идущий элемент: работает, на паузе, ждёт человека', () => {
    expect(queueStatus(going, run('r'))).toEqual({ kind: 'running' })
    expect(queueStatus(going, undefined)).toEqual({ kind: 'running' })
    expect(queueStatus(going, run('r', { state: 'paused' }))).toEqual({ kind: 'paused' })
    expect(queueStatus(going, run('r', { state: 'blocked' }))).toEqual({ kind: 'asking' })
  })

  it('пауза поверх вопроса - вопрос: на него можно ответить', () => {
    expect(queueStatus(going, run('r', { state: 'paused', asking: 'Allow?' }))).toEqual({
      kind: 'asking',
    })
  })

  it('стоит с причиной или свободна', () => {
    const held = queue('q', {
      items: [item('a', { state: 'failed' }), item('b')],
      hold: { reason: 'failed', itemId: 'a', at: 1 },
    })

    expect(queueStatus(held, undefined)).toEqual({ kind: 'held', reason: 'failed' })
    expect(queueStatus(queue('q'), undefined)).toEqual({ kind: 'idle' })
    expect(
      queueStatus(queue('q', { items: [item('a', { state: 'stopped' })] }), undefined),
    ).toEqual({ kind: 'held', reason: 'failed' })
    expect(queueStatus(queue('q', { items: [item('w')] }), undefined, true)).toEqual({
      kind: 'inLine',
    })
  })

  it('тон: провал и отказ красные, остановка рукой серая', () => {
    expect(statusTone({ kind: 'running' })).toBe('warning')
    expect(statusTone({ kind: 'asking' })).toBe('accent')
    expect(statusTone({ kind: 'held', reason: 'refused' })).toBe('danger')
    expect(statusTone({ kind: 'held', reason: 'failed' })).toBe('danger')
    expect(statusTone({ kind: 'held', reason: 'stopAfter' })).toBe('neutral')
    expect(statusTone({ kind: 'held', reason: 'interrupted' })).toBe('neutral')
    expect(statusTone({ kind: 'idle' })).toBe('neutral')
  })
})

describe('дорога и часы', () => {
  it('настроение дороги по состоянию прогона', () => {
    expect(roadMood('blocked')).toBe('asking')
    expect(roadMood('paused')).toBe('paused')
    expect(roadMood('running')).toBe('working')
  })
})

describe('элементы очереди', () => {
  it('ждущие по порядку и элемент остановки', () => {
    const held = queue('q', {
      items: [item('a', { state: 'done' }), item('b'), item('c')],
      hold: { reason: 'stopAfter', itemId: 'a', at: 1 },
    })

    expect(waitingItems(held).map((one) => one.id)).toEqual(['b', 'c'])
    expect(holdItemOf(held)?.id).toBe('a')
    expect(holdItemOf(queue('q'))).toBeNull()
    expect(holdItemOf({ ...held, hold: { reason: 'refused', itemId: 'gone', at: 1 } })).toBeNull()
  })

  it('Continue - на строке, с которой очередь пойдёт дальше', () => {
    const done = item('a', { state: 'done', runId: 'run-a' })
    const cut = item('b', { state: 'stopped', runId: 'run-b' })
    const next = item('c')
    const failedHold = { reason: 'failed' as const, itemId: 'b', at: 1 }
    const afterHold = { reason: 'stopAfter' as const, itemId: 'a', at: 1 }

    // Встала на несделанном, за ним ждут: Resume продолжает его прогон - кнопка на нём.
    expect(goOnOf(queue('q', { items: [done, cut, next], hold: failedHold }))).toEqual({
      itemId: 'b',
      how: 'resume',
    })
    // Встала после сделанного: Resume берёт первого ждущего - кнопка на нём.
    expect(goOnOf(queue('q', { items: [done, next, item('d')], hold: afterHold }))).toEqual({
      itemId: 'c',
      how: 'resume',
    })
    // Пометку за остановкой очередь пройдёт мимо - кнопка на сценарии после неё.
    expect(
      goOnOf(
        queue('q', { items: [done, item('p', { placeholder: true }), next], hold: afterHold }),
      ),
    ).toEqual({ itemId: 'c', how: 'resume' })
    // Отказ старта: отказавший сам первый ждущий - с него и пойдёт.
    const refused = item('c', { refusal: 'scenarioGone' })
    const refusedHold = { reason: 'refused' as const, itemId: 'c', at: 1 }

    expect(goOnOf(queue('q', { items: [done, refused], hold: refusedHold }))).toEqual({
      itemId: 'c',
      how: 'resume',
    })
    // Последний несделанный без ждущих (оборван выходом IDE): его прогон продолжается сам.
    const alone = queue('q', { items: [done, cut] })

    expect(goOnOf(alone)).toEqual({ itemId: 'b', how: 'carryOn', runId: 'run-b' })
    // Полоса без ждущих зовёт только Dismiss - строка продолжает сама.
    expect(goOnOf({ ...alone, hold: failedHold })).toEqual({
      itemId: 'b',
      how: 'carryOn',
      runId: 'run-b',
    })
    // Продолжать нечего: всё сделано, после стопа никого, без прогона, закрыта, занята.
    expect(goOnOf(queue('q', { items: [done] }))).toBeNull()
    expect(goOnOf(queue('q', { items: [done], hold: afterHold }))).toBeNull()
    expect(goOnOf(queue('q', { items: [done, { ...cut, runId: '' }] }))).toBeNull()
    expect(goOnOf({ ...alone, closedAt: 5 })).toBeNull()
    expect(goOnOf(queue('q', { items: [done, next], hold: afterHold, closedAt: 5 }))).toBeNull()
    expect(goOnOf(queue('q', { items: [cut, item('c', { state: 'running' })] }))).toBeNull()
    // Несделанный не последний - мимо следующего несделанного очередь его не продолжит.
    expect(
      goOnOf(queue('q', { items: [cut, item('c', { state: 'failed', runId: 'run-c' })] })),
    ).toEqual({ itemId: 'c', how: 'carryOn', runId: 'run-c' })
  })

  it('слова остановки', () => {
    const at = 1

    expect(holdWords({ reason: 'failed', itemId: 'a', at }, item('a', { state: 'stopped' }))).toBe(
      'failed',
    )
    expect(
      holdWords({ reason: 'stopAfter', itemId: 'a', at }, item('a', { doneByHand: true })),
    ).toBe('doneByHand')
    expect(
      holdWords({ reason: 'interrupted', itemId: 'a', at }, item('a', { state: 'done' })),
    ).toBe('interruptedDone')
    expect(
      holdWords({ reason: 'interrupted', itemId: 'a', at }, item('a', { state: 'stopped' })),
    ).toBe('interrupted')
  })
})

describe('очереди проекта', () => {
  it('только очереди этого проекта, в их порядке; снимка ещё нет - пусто', () => {
    const view = {
      queues: [
        queue('a', { projectPath: '/work/site' }),
        queue('b', { projectPath: '/work/app' }),
        queue('c', { projectPath: '/work/site' }),
      ],
    }

    expect(projectQueues(view, '/work/site').map((one) => one.id)).toEqual(['a', 'c'])
    expect(projectQueues(view, '/work/other')).toEqual([])
    expect(projectQueues(undefined, '/work/site')).toEqual([])
  })
})
