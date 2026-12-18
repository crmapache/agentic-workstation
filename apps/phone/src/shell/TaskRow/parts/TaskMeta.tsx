import { Flag, Lock, Play, Repeat, CirclePlay, CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerCardSummaryWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../TaskRow.module.scss'
import { waitsText } from '../TaskRow.utils'
import { dueText, dueToneOf, priorityToneOf } from '../../../lib/due.utils'

/** Прогоны, о которых стоит сказать в строке: стоит в очереди или идёт. */
const RUN_SHOWN = new Set(['waiting', 'running'])

/**
 * Метки задачи в одну строку, как на карточке окна: в работе, кого ждёт, срок (знак повтора у
 * повторяющейся), приоритет, прогон сценария; дальше - тихий текст.
 */
export const TaskMeta = ({
  task,
  today,
  clock,
  text,
}: {
  task: TrackerCardSummaryWire
  today: string
  clock: ClockFormatWire
  text: string
}) => {
  const { t } = useTranslation()
  const priority = priorityToneOf(task.priority)

  return (
    <>
      {task.doing && !task.done && (
        <Badge tone="info" variant="status" icon={CirclePlay}>
          {t('tracker.doing')}
        </Badge>
      )}
      {task.blocked && (
        <Badge variant="status" icon={Lock}>
          {waitsText(t, task.waits)}
        </Badge>
      )}
      {task.due && (
        <Badge
          tone={dueToneOf(task.due, today, task.done)}
          variant="status"
          icon={task.repeat ? Repeat : CalendarDays}>
          {dueText(t, task.due, today, clock)}
        </Badge>
      )}
      {priority && (
        <Badge tone={priority} variant="status" icon={Flag}>
          {t('tracker.priority', { level: task.priority })}
        </Badge>
      )}
      {task.run && RUN_SHOWN.has(task.run) && (
        <Badge tone="accent" variant="status" icon={Play}>
          {t(`tracker.runState.${task.run}`)}
        </Badge>
      )}
      {text && <span className={styles.text}>{text}</span>}
    </>
  )
}
