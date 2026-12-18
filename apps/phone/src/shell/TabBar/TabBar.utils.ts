import type { TrackerTaskWire } from '@agentic-workstation/remote-protocol/planning-wire-types'
import { attentionDue } from '@agentic-workstation/remote-protocol/tracker-attention'

import { isoDayOf } from '../../lib/days.utils'

/**
 * Сколько задач на сегодня и просрочено - по часам телефона: срок без пояса читается там, где
 * смотрят. Срок - внимания (ADR 0237): свой или открытого пункта лога, что раньше, - то же
 * правило, что корзины экрана Tasks, иначе метка и экран считали бы по-разному.
 */
export const tasksDueCount = (tasks: readonly TrackerTaskWire[], now: Date): number => {
  const today = isoDayOf(now)

  return tasks.filter((task) => {
    const due = attentionDue(task)

    return due !== null && due.date <= today
  }).length
}
