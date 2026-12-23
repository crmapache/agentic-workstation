import { Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { openWaits } from '@shared/tracker-waits'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../CardTile.module.scss'
import type { WaitLockProps } from '../CardTile.types'

/**
 * Галочка ждущей карточки (ADR 0230, 0274) - замок на её месте: отметить карточку сделанной нельзя,
 * пока не сделаны задачи и не случились обстоятельства, которых она ждёт. Подсказка называет их.
 */
export const WaitLock = ({ card }: WaitLockProps) => {
  const { t } = useTranslation()
  const label = t('tracker.card.waitsLock', { waits: openWaits(card).join(', ') })

  return (
    <Tooltip label={label} placement="top">
      <span className={styles.check} role="img" aria-label={label}>
        <Lock className={styles.lockIcon} aria-hidden />
      </span>
    </Tooltip>
  )
}
