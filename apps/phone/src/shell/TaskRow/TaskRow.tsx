import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import type {
  ClockFormatWire,
  TrackerCardSummaryWire,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import { ListRow } from '../ListRow/ListRow'
import styles from './TaskRow.module.scss'
import { TaskMark } from './parts/TaskMark'
import { TaskMeta } from './parts/TaskMeta'

/**
 * Задача трекера строкой (ADR 0232): отметка состояния слева (сделана, ждёт другую, в работе),
 * номер первым словом заголовка (ADR 0229), ниже - метки и где лежит или подзаголовок. Только
 * чтение: отметка - знак, а не галочка; нажатие открывает карточку.
 */
export const TaskRow = ({
  task,
  today,
  clock,
  place,
  onOpen,
}: {
  task: TrackerCardSummaryWire
  today: string
  clock: ClockFormatWire
  /** Где лежит (проект и поток) - в общем списке задач; на доске вместо него подзаголовок. */
  place?: string | undefined
  onOpen: () => void
}) => {
  const { t } = useTranslation()
  const title = task.title || t('tracker.noTitle')

  return (
    <ListRow
      title={
        <>
          {task.number !== null && <span className={styles.number}>{`#${task.number}`}</span>}
          <span className={clsx(task.done && styles.done)}>{title}</span>
        </>
      }
      description={
        <TaskMeta task={task} today={today} clock={clock} text={place ?? task.subtitle} />
      }
      leading={<TaskMark task={task} />}
      muted={task.done || task.blocked}
      wrap
      markFirstLine
      onClick={onOpen}
    />
  )
}
