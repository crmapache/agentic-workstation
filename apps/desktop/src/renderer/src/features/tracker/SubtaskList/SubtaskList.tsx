import { useTranslation } from 'react-i18next'

import styles from './SubtaskList.module.scss'
import type { SubtaskListProps } from './SubtaskList.types'
import { SubtaskRow } from './parts/SubtaskRow'

/** Все подзадачи карточки с галочками (ADR 0296): раскрытые на плитке и поверх доски. */
export const SubtaskList = ({ card, today }: SubtaskListProps) => {
  const { t } = useTranslation()

  return (
    <ul className={styles.list} aria-label={t('tracker.subtasks.title')}>
      {card.subtasks.map((one) => (
        <li key={one.id}>
          <SubtaskRow card={card} subtask={one} today={today} />
        </li>
      ))}
    </ul>
  )
}
