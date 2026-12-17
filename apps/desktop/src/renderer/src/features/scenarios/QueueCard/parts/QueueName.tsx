import type { MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../QueueCard.module.scss'
import type { QueueNameProps } from '../QueueCard.types'
import { QueueNameField } from './QueueNameField'

/**
 * Имя очереди - заголовок полосы. Двойной клик (или «Rename» в меню) ставит на его место поле:
 * имя от ИИ - лишь догадка по содержимому, и человек называет работу по-своему. Щелчок по имени
 * шапку не сворачивает (ADR 0231): двойной щелчок свернул бы и тут же развернул очередь.
 */
export const QueueName = ({ queue, isRenaming, onRenaming }: QueueNameProps) => {
  const { t } = useTranslation()

  const handleDone = () => onRenaming(false)

  const handleDoubleClick = () => onRenaming(true)

  // Щелчок, помеченный обработанным, площадь шапки не берёт (isAreaPress).
  const handleClick = (event: MouseEvent<HTMLHeadingElement>) => event.preventDefault()

  if (isRenaming) return <QueueNameField queue={queue} onDone={handleDone} />

  return (
    <Tooltip label={t('scenarios.queues.name.hint')}>
      <h3
        className={styles.name}
        data-case={letterCase(queue.name)}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}>
        {queue.name}
      </h3>
    </Tooltip>
  )
}
