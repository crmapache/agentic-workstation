import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { waitsProgress } from '@shared/tracker-waits'

import styles from '../CardTile.module.scss'
import type { WaitsStripProps } from '../CardTile.types'
import { ObstacleList } from '../../ObstacleList/ObstacleList'
import { CardRefButton } from './CardRefButton'

/**
 * Полоса ожидания сверху ждущей карточки (ADR 0230, вариант B прототипа): замок, «Waits for» и
 * номера задач, которых она ждёт (сделанные зачёркнуты), справа - сколько всего уже можно не ждать.
 * Под строкой - обстоятельства (ADR 0274) пунктами с галочкой: их отмечают прямо на доске.
 */
export const WaitsStrip = ({ card }: WaitsStripProps) => {
  const { t } = useTranslation()
  const { done, count } = waitsProgress(card)

  return (
    <div className={styles.waits}>
      <div className={styles.waitsHead}>
        <Lock className={styles.waitsIcon} aria-hidden />
        <span className={styles.waitsText} data-case="cap">
          {t('tracker.card.waitsFor')}
          {card.blockers.map((one) => (
            <CardRefButton key={one.id} target={one} />
          ))}
        </span>
        <span className={styles.waitsCount}>{`${done}/${count}`}</span>
      </div>
      {card.obstacles.length > 0 && (
        <div className={styles.obstacles}>
          <ObstacleList card={card} compact />
        </div>
      )}
    </div>
  )
}
