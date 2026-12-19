import type { GoalSummary } from '@shared/goals'
import type { TaskWriting } from '@shared/task-author'
import type { Task, TaskRunSummary } from '@shared/tasks'

export type TaskListProps = {
  /** Задания, которые ИИ пишет в фоне, и отказы - плашками над заданиями (ADR 0213). */
  writings: readonly TaskWriting[]
  tasks: readonly Task[]
  runs: readonly TaskRunSummary[]
  goals: readonly GoalSummary[]
  /** Задания, чья проверка идёт сейчас (ADR 0241). */
  checking: readonly string[]
  /** Запуски, ждущие конца идущего прогона, по заданиям (ADR 0243). */
  queued: Readonly<Record<string, number>>
  now: number
}

export type TaskRowProps = {
  task: Task
  lastRun: TaskRunSummary | null
  /** Живая жизнь поручения - сводкой; у задания по расписанию и без жизни - null. */
  life: GoalSummary | null
  /** Проверка перед запуском идёт прямо сейчас. */
  checking: boolean
  /** Сколько запусков ждёт конца идущего прогона. */
  queued: number
  now: number
}

/** Прогоны одного местного дня: ключ `YYYY-MM-DD`, момент для заголовка, прогоны по порядку. */
export type RunDay = { key: string; at: number; runs: TaskRunSummary[] }

export type RunListProps = { runs: readonly TaskRunSummary[]; now: number }

export type RunRowProps = { run: TaskRunSummary; now: number }

export type WritingNoticeProps = { writing: TaskWriting }

export type WritingClockProps = { since: number }
