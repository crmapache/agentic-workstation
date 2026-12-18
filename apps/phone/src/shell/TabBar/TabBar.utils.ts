import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'

import { isoDayOf } from '../../lib/days.utils'

/**
 * Сколько задач на сегодня и просрочено - по часам телефона: срок без пояса читается там, где
 * смотрят. Сделанных среди задач нет (IDE шлёт открытые).
 */
export const tasksDueCount = (tasks: readonly TrackerTaskWire[], now: Date): number => {
  const today = isoDayOf(now)

  return tasks.filter((task) => task.due !== null && task.due.date <= today).length
}
