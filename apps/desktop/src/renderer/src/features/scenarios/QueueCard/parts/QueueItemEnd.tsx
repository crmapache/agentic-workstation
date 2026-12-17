import styles from '../QueueCard.module.scss'
import type { QueueItemEndProps } from '../QueueCard.types'
import { waitingItems } from '../../scenarios-queues.utils'
import { QueueItemMenu } from './QueueItemMenu'

/**
 * Правый край строки - общей колонкой на весь список: у ждущей - меню (сдвинуть, остановить
 * после, убрать). У остальных колонка пустая: их цифры стоят сразу за состоянием, кнопки - внизу
 * раскрытой строки.
 */
export const QueueItemEnd = ({ queue, item }: QueueItemEndProps) => {
  if (item.state !== 'waiting') return <span className={styles.itemEnd} />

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
