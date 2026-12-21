import { it, expect, describe, afterEach } from 'vitest'

import type { TasksWire, TaskRunWire } from '@agentic-workstation/remote-protocol/task-wire-types'

import { bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { fakeDesk } from '../__fixtures__/fake-desk'
import { PROJECT_PATH, conversationOf } from '../__fixtures__/fake-ide'
import { buttonOf, noticeOf, fakeInbox } from '../__fixtures__/fake-inbox'
import { taskOf, fakeTasks, taskRunOf } from '../__fixtures__/fake-tasks'
import { projectKey } from './project-keys'
import { PROMPT_ON_PHONE } from './task-wire'

afterEach(stopBridges)

const KEY = projectKey(PROJECT_PATH)

const tasksSetup = () => {
  const setup = bridgeSetup()
  const tasks = fakeTasks()

  setup.ide.ports.desk = fakeDesk({ tasks: tasks.sources })

  return { ...setup, tasks }
}

const dataOf = <T>(outcome: unknown): T => (outcome as { data: T }).data

describe('задания на телефоне (ADR 0259)', () => {
  it('список проекта: задания с ритмом и сроком, прогоны новые первыми, папок машины нет', async () => {
    const { command, tasks } = tasksSetup()

    tasks.state.tasks = [
      taskOf({ prompt: `Look in ${PROJECT_PATH}/notes ${'x'.repeat(PROMPT_ON_PHONE * 2)}` }),
      taskOf({ id: 't2', projectPath: '/Users/someone/elsewhere' }),
      taskOf({
        id: 't3',
        skipAt: 5_000,
        checkState: { ...taskOf().checkState, failing: true, detail: 'Exit 2' },
      }),
    ]
    tasks.state.runs = [taskRunOf(), taskRunOf({ id: 'r0', state: 'failed', failure: 'crashed' })]
    tasks.state.checking = ['t1']

    const list = dataOf<TasksWire>(await command('tasks.list', { projectKey: KEY }))

    expect(list.tasks.map((task) => task.id)).toEqual(['t1', 't3'])
    expect(list.tasks[0]).toMatchObject({ skippable: true, checking: true, skipped: false })
    expect(list.tasks[0]?.prompt).toContain('{project}/notes')
    expect(list.tasks[0]?.prompt).toContain('not shown on the phone')
    expect(list.tasks[1]).toMatchObject({ skipped: true, checkFailure: 'Exit 2' })
    expect(list.runs.map((run) => [run.id, run.failure])).toEqual([
      ['r1', ''],
      ['r0', 'crashed'],
    ])
    expect(list.cut).toBe(false)
    expect(JSON.stringify(list)).not.toContain('/Users/someone/Projects')
    expect(await command('tasks.list', { projectKey: `p-${'A'.repeat(22)}` })).toMatchObject({
      ok: false,
      code: 'notFound',
    })
  })

  it('прогон целиком: отчёт, сон поручения, его открытые вопросы в уведомлениях', async () => {
    const { command, tasks, ide } = tasksSetup()
    const inbox = fakeInbox()

    ide.ports.inbox = { sources: inbox.sources, revision: 1 }
    inbox.state.items = [
      noticeOf({
        id: '0e0b5a54-7a51-4f43-9d0e-000000000001',
        kind: 'permission',
        origin: { kind: 'task', taskId: 't1', runId: 'r1' },
        actions: [buttonOf({ id: 'allow', kind: 'allow' })],
      }),
    ]
    tasks.state.tasks = [taskOf({ kind: 'goal' })]
    tasks.state.runs = [taskRunOf({ state: 'sleeping' })]
    tasks.state.goals.set('r1', {
      wait: {
        reason: 'a reply from Anna',
        since: 1,
        until: 0,
        person: false,
        watches: [],
        note: '',
      },
    } as never)

    const run = dataOf<TaskRunWire>(await command('tasks.run', { runId: 'r1' }))

    expect(run).toMatchObject({
      projectKey: KEY,
      report: 'All **quiet** today.',
      goal: true,
      hasChat: true,
      wait: { reason: 'a reply from Anna', until: 0, person: false },
      questions: ['0e0b5a54-7a51-4f43-9d0e-000000000001'],
    })
  })

  it('кнопки - методами TaskService, отказ - его словом, чужое - notFound', async () => {
    const { command, tasks } = tasksSetup()

    tasks.state.tasks = [taskOf()]
    tasks.state.runs = [taskRunOf()]

    await command('tasks.runNow', { taskId: 't1' })
    await command('tasks.setEnabled', { taskId: 't1', enabled: false })
    await command('tasks.skipNext', { taskId: 't1', skip: true })
    await command('tasks.stop', { runId: 'r1' })
    await command('tasks.tell', { runId: 'r1', text: 'add totals' })
    await command('tasks.resume', { runId: 'r1' })
    await command('tasks.again', { runId: 'r1' })
    await command('tasks.wake', { runId: 'r1' })
    expect(tasks.calls).toEqual([
      ['runNow', 't1'],
      ['setEnabled', 't1', false],
      ['skipNext', 't1', true],
      ['stop', 'r1'],
      ['tell', 'r1', 'add totals'],
      ['resume', 'r1'],
      ['again', 'r1'],
      ['wake', 'r1'],
    ])

    tasks.state.refuse = 'runBusy'
    expect(await command('tasks.again', { runId: 'r1' })).toMatchObject({
      code: 'refused',
      detail: 'runBusy',
    })
    expect(await command('tasks.stop', { runId: 'nope' })).toMatchObject({ code: 'notFound' })
  })

  it('открыть чатом - вкладка разговора прогона по его сессии', async () => {
    const { command, tasks, ide } = tasksSetup()

    tasks.state.tasks = [taskOf()]
    tasks.state.runs = [taskRunOf()]
    ide.state.conversations = [
      ...ide.state.conversations,
      conversationOf({ id: 'tab-of-run', sessionId: 's-run-1' }),
    ]

    expect(await command('tasks.openChat', { runId: 'r1' })).toMatchObject({
      ok: true,
      data: { projectKey: KEY, conversationId: 'tab-of-run' },
    })
    expect(tasks.calls).toEqual([['openChat', 'r1']])
  })

  it('журнал прогона: конец ленты; журнала нет - found false', async () => {
    const { command, tasks } = tasksSetup()

    tasks.state.tasks = [taskOf()]
    tasks.state.runs = [taskRunOf()]
    expect(await command('tasks.log', { runId: 'r1' })).toMatchObject({
      ok: true,
      data: { found: false },
    })

    tasks.state.feed = {
      conversationId: 'x',
      items: [
        { id: 'a1', kind: 'assistant', text: 'Done.', streaming: false, parentToolUseId: null },
      ],
      tasks: [],
      hasEarlier: false,
    } as never
    expect(await command('tasks.log', { runId: 'r1' })).toMatchObject({
      ok: true,
      data: { found: true, items: [{ id: 'a1' }], hasEarlier: false },
    })
  })

  it('IDE без заданий - отказ своим словом', async () => {
    const { command } = bridgeSetup()

    expect(await command('tasks.list', { projectKey: KEY })).toMatchObject({
      code: 'refused',
      detail: 'notSupported',
    })
  })
})
