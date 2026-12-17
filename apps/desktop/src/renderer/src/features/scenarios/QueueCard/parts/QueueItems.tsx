import { useTranslation } from 'react-i18next'

import styles from '../QueueCard.module.scss'
import type { QueueItemsProps } from '../QueueCard.types'
import { itemRunOf } from '../QueueCard.utils'
import { QueueItemChip } from './QueueItemChip'

/**
 * Дорога очереди (ADR 0231): строки сверху вниз в том порядке, в каком идут, - прошедшие, идущая,
 * ждущие, кружки на одном рельсе. Каждой - сводка её прогона для цифр и, одной, - то, что очередь
 * пойдёт дальше с неё (Continue).
 */
export const QueueItems = ({ queue, live, runs, goOn }: QueueItemsProps) => {
  const { t } = useTranslation()

  return (
    <ol className={styles.items} aria-label={t('scenarios.queues.items.label')}>
      {queue.items.map((item, index) => (
        <QueueItemChip
          key={item.id}
          queue={queue}
          item={item}
          number={index + 1}
          run={itemRunOf(item, live, runs)}
          isPassed={item.state === 'done' && queue.items[index + 1]?.state === 'done'}
          goOn={goOn?.itemId === item.id ? goOn : null}
        />
      ))}
    </ol>
  )
}
