import {
  Flag,
  Lock,
  Play,
  Repeat,
  CircleDot,
  CirclePlay,
  ListChecks,
  CalendarDays,
  CalendarClock,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerCardSummaryWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'
import { taskDay } from '@agentic-workstation/remote-protocol/tracker-attention'
import { Badge } from '@agentic-workstation/ui/Badge'

import styles from '../TaskRow.module.scss'
import { waitsText } from '../TaskRow.utils'
import { dueText, dueToneOf, checksText, checkToneOf, priorityToneOf } from '../../../lib/due.utils'

/** Прогоны, о которых стоит сказать в строке: стоит в очереди или идёт. */
const RUN_SHOWN = new Set(['waiting', 'running'])

/**
 * Метки задачи в одну строку, как на карточке окна: в работе, кого ждёт, её день (знак повтора у
 * повторяющейся) и отдельно общий срок, если он впереди (ADR 0296), сколько подзадач сделано, открытые пункты лога с ближайшим сроком проверки (ADR 0237: свой срок, тоном и у
 * сделанной), приоритет, прогон сценария; дальше - тихий текст.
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
  const checks = task.checks && task.checks.open > 0 ? task.checks : null
  const day = taskDay(task)
  const isDueAhead = !task.done && task.due !== null && day !== null && task.due.date > day.date

  return (
    <>
      {task.doing && !task.done && (
        <Badge tone="info" variant="status" icon={CirclePlay}>
          {t('tracker.doing')}
        </Badge>
      )}
      {task.blocked && (
        <Badge variant="status" icon={Lock}>
          {waitsText(t, task.waits, task.obstacles)}
        </Badge>
      )}
      {day && (
        <Badge
          tone={dueToneOf(day, today, task.done)}
          variant="status"
          icon={task.repeat ? Repeat : CalendarDays}>
          {dueText(t, day, today, clock)}
        </Badge>
      )}
      {isDueAhead && task.due && (
        <Badge variant="status" icon={CalendarClock}>
          {t('tracker.dueAhead', { when: dueText(t, task.due, today, clock) })}
        </Badge>
      )}
      {task.steps && (
        <Badge
          tone={task.steps.done === task.steps.total ? 'success' : 'neutral'}
          variant="status"
          icon={ListChecks}
          iconLabel={t('tracker.subtasks.title')}>
          {`${task.steps.done}/${task.steps.total}`}
        </Badge>
      )}
      {checks && (
        <Badge
          tone={checkToneOf(checks.next, today)}
          variant="status"
          icon={CircleDot}
          iconLabel={t('tracker.checks', { count: checks.open })}>
          {checksText(t, checks, today, clock)}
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
