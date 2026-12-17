import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { numberedTitle } from '@shared/tracker-link'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../CardTile.module.scss'
import type { WaitLockProps } from '../CardTile.types'

/**
 * Галочка ждущей карточки (ADR 0230) - замок на её месте: отметить карточку сделанной нельзя, пока
 * не сделаны те, кого она ждёт. Подсказка называет их.
 */
export const WaitLock = ({ card }: WaitLockProps) => {
  const { t } = useTranslation()
  const cards = card.blockers
    .filter((one) => !one.done)
    .map((one) => numberedTitle(one))
    .join(', ')
  const label = t('tracker.card.waitsLock', { cards })

  return (
    <Tooltip label={label} placement="top">
      <span className={styles.check} role="img" aria-label={label}>
        <Lock className={styles.lockIcon} aria-hidden />
      </span>
    </Tooltip>
  )
}
