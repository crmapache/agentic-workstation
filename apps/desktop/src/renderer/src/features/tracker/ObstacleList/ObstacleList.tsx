import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { isLockedWith } from '@shared/tracker'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import { useTrackerActions } from '../tracker.actions'
import styles from './ObstacleList.module.scss'
import type { ObstacleListProps } from './ObstacleList.types'

/**
 * Обстоятельства, которых ждёт карточка (ADR 0274), пунктами в её окне: галочка «случилось» и текст.
 * Случилось последнее - карточка снова доступна. На доске их только читают (ADR 0297,
 * WaitsObstacles). У закрытой карточки (ADR 0110) пункты только читаются и здесь. Задачи, которых
 * она ждёт, - не здесь (CardRefList).
 */
export const ObstacleList = ({ card }: ObstacleListProps) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const isLocked = isLockedWith(card.lock, card.done)

  const handleToggle = (id: string) =>
    void apply({
      kind: 'card.update',
      id: card.id,
      fields: {
        obstacles: card.obstacles.map((one) => (one.id === id ? { ...one, done: !one.done } : one)),
      },
    })

  return (
    <ul className={styles.list} aria-label={t('tracker.card.obstacles')}>
      {card.obstacles.map((one) => (
        <li key={one.id}>
          <button
            type="button"
            role="checkbox"
            aria-checked={one.done}
            className={styles.row}
            disabled={isLocked}
            onClick={() => handleToggle(one.id)}>
            <span className={styles.mark}>
              <ChoiceMark shape="square" checked={one.done} tone="success" />
            </span>
            <span
              className={clsx(styles.text, one.done && styles.done)}
              data-case={letterCase(one.text)}>
              {one.text}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
