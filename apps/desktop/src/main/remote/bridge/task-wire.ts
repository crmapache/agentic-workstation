import type { GoalLife } from '@shared/goals'
import type { InboxItem } from '@shared/inbox'
import { isInboxAsking } from '@shared/inbox'
import type { Task, TaskRun, TasksState, TaskRunSummary } from '@shared/tasks'
import { isNextSkipped, isRepeatingSchedule } from '@shared/tasks'

import type { ClockFormatWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import type {
  TaskWire,
  TasksWire,
  TaskRunWire,
  TaskRunSummaryWire,
} from '@agentic-workstation/remote-protocol/task-wire-types'

import type { Redact } from './fit'
import { asIs, sizeOf, cutText, fitValue, redactStrings } from './fit'
import { READ_BUDGET } from './reads-fit'

/**
 * Задания и прогоны телефону (ADR 0259): без папок машины и без проверки перед запуском (её
 * команда - в окне); текст задания и отчёт урезаются честно, с пометкой.
 */

/** Текст задания на телефоне: что велено, а не документ - его целиком правят за столом. */
export const PROMPT_ON_PHONE = 2 * 1024

/** Отчёт прогона на экране прогона - целиком, сколько влезает в кадр с запасом. */
export const REPORT_ON_PHONE = 64 * 1024

/** Подробность сбоя - строкой, не простынёй. */
const DETAIL_ON_PHONE = 1024

const taskWire = (task: Task, state: Pick<TasksState, 'checking' | 'queued'>): TaskWire => ({
  id: task.id,
  kind: task.kind,
  name: task.name,
  prompt: cutText(task.prompt, PROMPT_ON_PHONE),
  provider: task.provider,
  schedule: {
    ...task.schedule,
    days: [...task.schedule.days],
    windows: task.schedule.windows.map(({ from, to }) => ({ from, to })),
  },
  enabled: task.enabled,
  nextAt: task.nextAt,
  skipped: isNextSkipped(task),
  skippable: task.kind === 'schedule' && task.enabled && isRepeatingSchedule(task.schedule),
  checking: state.checking.includes(task.id),
  queued: state.queued[task.id] ?? 0,
  checkFailure: task.checkState.failing ? cutText(task.checkState.detail, DETAIL_ON_PHONE) : '',
})

export const runSummaryWire = (run: TaskRunSummary): TaskRunSummaryWire => ({
  id: run.id,
  taskId: run.taskId,
  taskName: run.taskName,
  provider: run.provider,
  state: run.state,
  trigger: run.trigger,
  startedAt: run.startedAt,
  endedAt: run.endedAt,
  failure: run.failure ?? '',
  skip: run.skip ?? '',
  preview: run.preview,
  costUsd: run.costUsd,
  asking: run.asking,
  folded: run.folded,
})

/**
 * Задания проекта и их прогоны, новые первыми; в кадр - все задания и сколько влезло прогонов
 * (cut - старые остались в IDE).
 */
export const tasksWire = (
  state: TasksState,
  projectPath: string,
  clock: ClockFormatWire,
  redact: Redact = asIs,
  budget = READ_BUDGET,
): TasksWire | null => {
  const tasks = state.tasks
    .filter((task) => task.projectPath === projectPath)
    .map((task) => taskWire(task, state))
  const runs = state.runs.filter((run) => run.projectPath === projectPath).map(runSummaryWire)
  const head = fitValue({ tasks, runs: [], clock, cut: false }, budget, redact)

  if (!head) return null

  const kept: TaskRunSummaryWire[] = []
  let used = sizeOf(head) + 16

  for (const run of redactStrings(runs, redact) as TaskRunSummaryWire[]) {
    const size = sizeOf(run) + 1

    if (used + size > budget) break

    kept.push(run)
    used += size
  }

  return { ...head, runs: kept, cut: kept.length < runs.length }
}

/** Открытые вопросы прогона в уведомлениях: ответ - там, телефон ведёт на них по id. */
export const runQuestions = (items: readonly InboxItem[], runId: string): string[] =>
  items
    .filter(
      (item) =>
        isInboxAsking(item) &&
        item.arrivedAt > 0 &&
        item.origin.kind === 'task' &&
        item.origin.runId === runId,
    )
    .map((item) => item.id)

/** Прогон целиком: отчёт разметкой, сбой подробностью, сон поручения. */
export const runWire = (
  run: TaskRun,
  summary: TaskRunSummary,
  extras: {
    projectKey: string
    goal: GoalLife | null
    isGoal: boolean
    questions: string[]
  },
  redact: Redact = asIs,
  budget = READ_BUDGET,
): TaskRunWire | null => {
  const wait = extras.goal?.wait ?? null
  const wire: TaskRunWire = {
    ...runSummaryWire(summary),
    projectKey: extras.projectKey,
    report: cutText(run.report, REPORT_ON_PHONE),
    detail: cutText(run.detail, DETAIL_ON_PHONE),
    hasChat: run.sessionId !== '',
    goal: extras.isGoal,
    wait: wait && { reason: wait.reason, until: wait.until, person: wait.person },
    questions: extras.questions,
  }

  return fitValue(wire, budget, redact)
}
