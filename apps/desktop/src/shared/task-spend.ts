import type { Task, TaskSpend } from './tasks'

/**
 * Трата задания за местный день и потолок (ADR 0244) - одним счётом у главного процесса и окна.
 * День - календарём машины, а не сутками от полуночи UTC: «до конца местного дня» человек считает
 * по своим часам.
 */

/** Местный день YYYY-MM-DD. */
export const dayKey = (now: number): string => {
  const date = new Date(now)
  const pad = (value: number) => String(value).padStart(2, '0')

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Трата сегодня: запись другого дня - ноль. */
export const spentToday = (task: Pick<Task, 'spend'>, now: number): number =>
  task.spend.day === dayKey(now) ? task.spend.usd : 0

/** Трата после прогона: к сегодняшней прибавить, вчерашняя запись начинается заново. */
export const withSpent = (task: Task, usd: number, now: number): TaskSpend => {
  const day = dayKey(now)
  const today = task.spend.day === day

  return {
    day,
    usd: Math.round(((today ? task.spend.usd : 0) + Math.max(0, usd)) * 10_000) / 10_000,
    capped: today && task.spend.capped,
  }
}

/** Задание дошло до потолка сегодня: плановые запуски пропускаются до конца дня. */
export const isOverBudget = (task: Pick<Task, 'spend' | 'dailyBudgetUsd'>, now: number): boolean =>
  task.dailyBudgetUsd > 0 && spentToday(task, now) >= task.dailyBudgetUsd

/** Отметить, что о потолке сегодня сказано: уведомление одно на день. */
export const cappedToday = (task: Task, now: number): TaskSpend => ({
  day: dayKey(now),
  usd: spentToday(task, now),
  capped: true,
})
