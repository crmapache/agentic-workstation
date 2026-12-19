import type { TaskWriting, TaskWritingFailure } from '@shared/task-author'
import type { Task, TaskDraft } from '@shared/tasks'

import type { ScheduleForm } from '../tasks.types'

export type TaskModalProps = {
  /** Правка задания по id; null - новое. */
  taskId: string | null
  /** Отказ письма ИИ, открытый по Edit на плашке (ADR 0213); иначе null. */
  seed: TaskWriting | null
}

export type ScheduleFieldsProps = {
  schedule: ScheduleForm
  /** Срок, который сохранённое задание пропускает; 0 - пропуска нет. */
  skipAt: number
  onChange: (schedule: ScheduleForm) => void
}

/** Дни недели ритма чипами: weekly и interval, пустой набор - каждый день. */
export type WeekdayChipsProps = {
  days: readonly number[]
  onChange: (days: number[]) => void
}

/** Поля interval: шаг, дни и окна времени. */
export type IntervalFieldsProps = Omit<ScheduleFieldsProps, 'skipAt'>

/** Строка под ритмом: следующий запуск, пропуск и прогонов в день у interval. */
export type NextRunNoteProps = Omit<ScheduleFieldsProps, 'onChange'>

export type RunOptionsProps = {
  draft: TaskDraft
  onChange: (patch: Partial<TaskDraft>) => void
}

export type GoalFieldsProps = RunOptionsProps

/** Вкладка нового задания: написать с ИИ или заполнить форму руками. */
export type TaskModalMode = 'ai' | 'form'

export type AuthorPaneProps = {
  description: string
  /** Отказ письма ИИ, открытый по Edit, - под словами; у нового - null. */
  failure: TaskWritingFailure | null
  onDescribe: (description: string) => void
}

export type ProjectFieldProps = {
  /** Задание, как оно сохранено: его проект - откуда перенос. */
  task: Task
  value: string
  onPick: (projectPath: string) => void
}

export type FormPaneProps = {
  /** Сохранённое задание при правке; null - новое, его проект - открытый. */
  task: Task | null
  draft: TaskDraft
  schedule: ScheduleForm
  onChange: (patch: Partial<TaskDraft>) => void
  onChangeSchedule: (schedule: ScheduleForm) => void
}

/** Проверка перед запуском (ADR 0241); task - сохранённое задание: его последний итог. */
export type CheckFieldsProps = {
  task: Task | null
  draft: TaskDraft
  onChange: (patch: Partial<TaskDraft>) => void
}

export type CheckResultProps = { task: Task }
