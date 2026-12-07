import { useTranslation } from 'react-i18next'

import styles from '../QueueCard.module.scss'
import type { QueueItemsProps } from '../QueueCard.types'
import { itemRunOf } from '../QueueCard.utils'
import { goOnOf } from '../../scenarios-queues.utils'
import { QueueItemChip } from './QueueItemChip'

/**
 * Элементы очереди в том порядке, в каком идут: прошедшие, идущий, ждущие. Каждому - сводка его
 * прогона для цифр и, одному, - кнопка Continue, если очередь стоит и пойдёт дальше с него.
 */
export const QueueItems = ({ queue, live, runs }: QueueItemsProps) => {
  const { t } = useTranslation()
  const goOn = goOnOf(queue)

  return (
    <ol className={styles.items} aria-label={t('scenarios.queues.items.label')}>
      {queue.items.map((item, index) => (
        <QueueItemChip
          key={item.id}
          queue={queue}
          item={item}
          number={index + 1}
          run={itemRunOf(item, live, runs)}
          goOn={goOn?.itemId === item.id ? goOn : null}
        />
      ))}
    </ol>
  )
}
