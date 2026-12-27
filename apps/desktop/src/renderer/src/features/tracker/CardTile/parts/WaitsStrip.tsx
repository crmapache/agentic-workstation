import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { openSubtasks, subtasksHold } from '@shared/tracker-subtasks'
import { waitsProgress } from '@shared/tracker-waits'

import styles from '../CardTile.module.scss'
import type { WaitsStripProps } from '../CardTile.types'
import { ObstacleList } from '../../ObstacleList/ObstacleList'
import { CardRefButton } from './CardRefButton'

/**
 * Полоса ожидания сверху ждущей карточки (ADR 0230, вариант B прототипа): замок, «Waits for» и
 * номера задач, которых она ждёт (сделанные зачёркнуты), справа - сколько всего уже можно не ждать.
 * Под строкой - обстоятельства (ADR 0274) пунктами с галочкой: их отмечают прямо на доске. Держат
 * карточку её же подзадачи (ADR 0296) - чего они ждут, словами здесь же, а отмечают их внизу плитки.
 */
export const WaitsStrip = ({ card }: WaitsStripProps) => {
  const { t } = useTranslation()
  const { done, count } = waitsProgress(card)
  const waits = subtasksHold(card.subtasks) ? openSubtasks(card.subtasks) : []

  return (
    <div className={styles.waits}>
      <div className={styles.waitsHead}>
        <Lock className={styles.waitsIcon} aria-hidden />
        <span className={styles.waitsText} data-case="cap">
          {t('tracker.card.waitsFor')}
          {card.blockers.map((one) => (
            <CardRefButton key={one.id} target={one} />
          ))}
          {waits.length > 0 && ` ${[...new Set(waits.map((one) => one.waits))].join(', ')}`}
        </span>
        {count > 0 && <span className={styles.waitsCount}>{`${done}/${count}`}</span>}
      </div>
      {card.obstacles.length > 0 && (
        <div className={styles.obstacles}>
          <ObstacleList card={card} compact />
        </div>
      )}
    </div>
  )
}
