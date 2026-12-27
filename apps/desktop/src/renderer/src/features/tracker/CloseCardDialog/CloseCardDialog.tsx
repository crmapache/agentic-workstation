import { useTranslation } from 'react-i18next'

import { openSubtasks } from '@shared/tracker-subtasks'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import styles from './CloseCardDialog.module.scss'
import type { CloseCardDialogProps } from './CloseCardDialog.types'

/**
 * Карточку закрывают, а подзадачи остались (ADR 0296): вопрос с их списком - отметить и их или
 * оставить карточку открытой. Модели на том же месте приходит отказ.
 */
export const CloseCardDialog = ({ card, onAnswer }: CloseCardDialogProps) => {
  const { t } = useTranslation()
  const left = openSubtasks(card.subtasks)

  return (
    <ConfirmDialog
      open
      tone="primary"
      title={t('tracker.closeCard.title', { count: left.length })}
      note={t('tracker.closeCard.note')}
      cancelLabel={t('tracker.closeCard.keep')}
      confirmLabel={t('tracker.closeCard.close')}
      onConfirm={() => onAnswer(true)}
      onClose={() => onAnswer(false)}>
      <ul className={styles.left}>
        {left.map((one) => (
          <li key={one.id}>
            {one.waits
              ? t('tracker.closeCard.waiting', { text: one.text, waits: one.waits })
              : one.text}
          </li>
        ))}
      </ul>
    </ConfirmDialog>
  )
}
