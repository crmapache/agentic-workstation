import type { ConversationFeed } from '@shared/conversation-feed'
import { DEFAULT_GOAL } from '@shared/goals'
import type { GoalLife } from '@shared/goals'
import { NO_CHECK, NO_SPEND, NO_CHECK_STATE } from '@shared/tasks'
import type { Task, TaskRun, TaskCode, TasksState } from '@shared/tasks'

import type { TasksSources } from '../bridge/desk-ports'
import { PROJECT_PATH } from './fake-ide'

/**
 * Задания для тестов моста (ADR 0259): книга заданий и прогонов руками теста, действия пишутся
 * вызовами, отказ - тот код, что тест поставил.
 */

export const taskOf = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  kind: 'schedule',
  name: 'Morning digest',
  projectPath: PROJECT_PATH,
  prompt: 'Read the inbox and write a digest.',
  schedule: {
    repeat: 'daily',
    at: 9 * 60,
    days: [],
    monthDay: 1,
    date: '',
    every: 60,
    windows: [],
  },
  enabled: true,
  catchUp: true,
  report: true,
  provider: 'claude',
  model: '',
  effort: '',
  permissionMode: 'auto',
  goal: DEFAULT_GOAL,
  check: NO_CHECK,
  checkState: NO_CHECK_STATE,
  instructions: 'full',
  dailyBudgetUsd: 0,
  spend: NO_SPEND,
  createdAt: 1,
  updatedAt: 1,
  nextAt: 5_000,
  skipAt: 0,
  ...over,
})

export const taskRunOf = (over: Partial<TaskRun> = {}): TaskRun => ({
  id: 'r1',
  taskId: 't1',
  taskName: 'Morning digest',
  provider: 'claude',
  projectPath: PROJECT_PATH,
  sessionId: 's-run-1',
  trigger: 'schedule',
  state: 'done',
  dueAt: 1_000,
  startedAt: 1_000,
  endedAt: 2_000,
  updatedAt: 2_000,
  report: 'All **quiet** today.',
  failure: null,
  skip: null,
  detail: '',
  costUsd: 0.12,
  asking: 0,
  notified: false,
  folded: 1,
  ...over,
})

export const fakeTasks = () => {
  const calls: unknown[][] = []
  const state: {
    tasks: Task[]
    runs: TaskRun[]
    goals: Map<string, GoalLife>
    feed: ConversationFeed | null
    refuse: TaskCode | null
    checking: string[]
  } = { tasks: [], runs: [], goals: new Map(), feed: null, refuse: null, checking: [] }
  const view = (): TasksState => ({
    tasks: state.tasks,
    runs: state.runs.map(({ report, ...run }) => ({ ...run, preview: report.slice(0, 40) })),
    goals: [],
    checking: state.checking,
    queued: {},
  })
  const outcome = (name: string, ...args: unknown[]) => {
    calls.push([name, ...args])

    return state.refuse
      ? { ok: false as const, code: state.refuse }
      : { ok: true as const, state: view() }
  }
  const sources: TasksSources = {
    view,
    run: (runId) => state.runs.find((run) => run.id === runId) ?? null,
    goal: (runId) => state.goals.get(runId) ?? null,
    log: (runId, earlier) => {
      calls.push(['log', runId, earlier])

      return Promise.resolve({ found: state.feed !== null, feed: state.feed })
    },
    runNow: (taskId) => {
      calls.push(['runNow', taskId])

      return Promise.resolve(
        state.refuse
          ? { ok: false as const, code: state.refuse }
          : { ok: true as const, state: view(), runId: 'r9', way: 'started' as const },
      )
    },
    setEnabled: (taskId, enabled) => Promise.resolve(outcome('setEnabled', taskId, enabled)),
    skipNext: (taskId, skip) => Promise.resolve(outcome('skipNext', taskId, skip)),
    stop: (runId) => outcome('stop', runId),
    tell: (runId, text) => Promise.resolve(outcome('tell', runId, text)),
    resume: (runId) => Promise.resolve(outcome('resume', runId)),
    again: (runId) => Promise.resolve(outcome('again', runId)),
    wake: (runId) => Promise.resolve(outcome('wake', runId)),
    openChat: (runId) => Promise.resolve(outcome('openChat', runId)),
  }

  return { state, calls, sources }
}
