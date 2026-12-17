import clsx from 'clsx'

import styles from '../QueueCard.module.scss'
import type { QueueItemEndProps } from '../QueueCard.types'
import { waitingItems } from '../../scenarios-queues.utils'
import { QueueItemMenu } from './QueueItemMenu'
import { RunReadings } from './RunReadings'

/**
 * Правый край строки - общей колонкой на весь список, чтобы цифры строк стояли одна под другой:
 * у прошедшего и идущего - показания его прогона, у ждущего - меню (сдвинуть, остановить после,
 * убрать). Ни того, ни другого - колонка у строки пустая.
 */
export const QueueItemEnd = ({ queue, item, run }: QueueItemEndProps) => {
  if (item.state === 'waiting') {
    const waiting = waitingItems(queue)
    const place = waiting.findIndex((one) => one.id === item.id)

    return (
      <span className={styles.itemEnd}>
        <QueueItemMenu
          queue={queue}
          item={item}
          isFirst={place === 0}
          isLast={place === waiting.length - 1}
        />
      </span>
    )
  }

  return run ? (
    <span className={clsx(styles.itemEnd, styles.itemReadings)}>
      <RunReadings run={run} />
    </span>
  ) : null
}
