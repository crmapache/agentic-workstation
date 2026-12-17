import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import styles from '../CardTile.module.scss'
import type { WaitsStripProps } from '../CardTile.types'
import { CardRefButton } from './CardRefButton'

/**
 * Полоса ожидания сверху ждущей карточки (ADR 0230, вариант B прототипа): замок, «Waits for» и
 * номера всех, кого она ждёт (сделанные зачёркнуты), справа - сколько из них уже сделано.
 */
export const WaitsStrip = ({ card }: WaitsStripProps) => {
  const { t } = useTranslation()
  const done = card.blockers.filter((one) => one.done).length

  return (
    <div className={styles.waits}>
      <Lock className={styles.waitsIcon} aria-hidden />
      <span className={styles.waitsText} data-case="cap">
        {t('tracker.card.waitsFor')}
        {card.blockers.map((one) => (
          <CardRefButton key={one.id} target={one} />
        ))}
      </span>
      <span className={styles.waitsCount}>{`${done}/${card.blockers.length}`}</span>
    </div>
  )
}
