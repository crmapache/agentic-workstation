import { WEEKEND, WORK_DAYS, RANGE_FROM } from './week-days.constants'
import type { DaysWords } from './week-days.types'

const sameDays = (left: readonly number[], right: readonly number[]) =>
  left.length === right.length && left.every((day, index) => day === right[index])

/**
 * Дни недели по порядку (1 - понедельник) словами: «Weekdays», «Weekends», «Mon-Thu, Sat». Одни на
 * рабочие часы очереди и ритм задания. Пустой набор каждый понимает по-своему (у очереди - никогда,
 * у задания - каждый день) и решает сам до вызова.
 */
export const daysWords = (days: readonly number[], name: (day: number) => string): DaysWords => {
  if (days.length === 7) return { key: 'everyDay', days: '' }
  if (sameDays(days, WORK_DAYS)) return { key: 'weekdays', days: '' }
  if (sameDays(days, WEEKEND)) return { key: 'weekend', days: '' }

  const parts: string[] = []

  for (let start = 0; start < days.length;) {
    let end = start

    while (end + 1 < days.length && (days[end + 1] ?? 0) === (days[end] ?? 0) + 1) end += 1

    const run = days.slice(start, end + 1)

    if (run.length >= RANGE_FROM) parts.push(`${name(run[0] ?? 1)}-${name(run.at(-1) ?? 1)}`)
    else parts.push(...run.map(name))

    start = end + 1
  }

  return { key: 'list', days: parts.join(', ') }
}
