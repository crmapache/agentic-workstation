import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useModalDialog } from '@agentic-workstation/ui/Dialog.hooks'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { LiveScreen } from '@agentic-workstation/ui/LiveScreen'

import styles from './LiveStage.module.scss'
import type { LiveStageProps } from './LiveStage.types'

/**
 * Картинка работы ИИ на весь экран телефона (ADR 0310, 0311). Страница и экран компьютера - шире, чем
 * выше: на стоячем телефоне картинка ложится набок и выходит вдвое крупнее. Закрывается крестиком и
 * нажатием на неё.
 */
export const LiveStage = ({ feed, label, dimmed = false, open, onClose }: LiveStageProps) => {
  const { t } = useTranslation()
  const ref = useModalDialog(open)

  return (
    <dialog ref={ref} aria-label={label} className={styles.stage} onClose={onClose}>
      {open && (
        <button
          type="button"
          className={styles.picture}
          aria-label={t('common.close')}
          onClick={onClose}>
          <LiveScreen feed={feed} label={label} size="stage" dimmed={dimmed} />
        </button>
      )}
      <div className={styles.close}>
        <IconButton icon={X} size="touch" label={t('common.close')} onClick={onClose} />
      </div>
    </dialog>
  )
}
