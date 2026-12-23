import type { MouseEvent } from 'react'
import { clsx } from 'clsx'
import { useTranslation } from 'react-i18next'

import { isLockedWith } from '@shared/tracker'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'

import { useTrackerActions } from '../tracker.actions'
import styles from './ObstacleList.module.scss'
import type { ObstacleListProps } from './ObstacleList.types'

/** Нажатие по пункту - не нажатие по плитке: она не открывается и не едет за рукой. */
const keepCard = (event: MouseEvent) => event.stopPropagation()

/**
 * Обстоятельства, которых ждёт карточка (ADR 0274), пунктами: галочка «случилось» и текст. Отметить
 * можно прямо на плитке и в окне карточки; случилось последнее - карточка снова доступна. У закрытой
 * карточки (ADR 0110) пункты только читаются. Задачи, которых она ждёт, - не здесь (CardRefList).
 */
export const ObstacleList = ({ card, compact = false }: ObstacleListProps) => {
  const { t } = useTranslation()
  const { apply } = useTrackerActions()
  const isLocked = isLockedWith(card.lock, card.done)

  const handleToggle = (event: MouseEvent, id: string) => {
    event.stopPropagation()
    void apply({
      kind: 'card.update',
      id: card.id,
      fields: {
        obstacles: card.obstacles.map((one) => (one.id === id ? { ...one, done: !one.done } : one)),
      },
    })
  }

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
            onMouseDown={keepCard}
            onClick={(event) => handleToggle(event, one.id)}>
            <span className={styles.mark}>
              <ChoiceMark shape="square" checked={one.done} tone="success" />
            </span>
            <span
              className={clsx(styles.text, compact && styles.compact, one.done && styles.done)}
              data-case={letterCase(one.text)}>
              {one.text}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
