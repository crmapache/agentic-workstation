import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import styles from '../EntryModal.module.scss'
import type { DeleteDialogProps } from '../EntryModal.types'

/**
 * «Delete this entry?» перед удалением записи: вернуть её нечем, поэтому вопрос называет запись.
 * Кнопка удаления красная и не в фокусе: Enter сразу после нажатия запись не сотрёт.
 */
export const DeleteDialog = ({ open, title, onCancel, onConfirm }: DeleteDialogProps) => {
  const { t } = useTranslation()

  return (
    <Dialog
      open={open}
      title={t('vault.delete.title')}
      onSubmit={onConfirm}
      onClose={onCancel}
      actions={
        <>
          <Button type="button" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger">
            {t('vault.delete.submit')}
          </Button>
        </>
      }>
      <div className={styles.question}>
        <div className={styles.subject}>{title}</div>
        <p className={styles.note}>{t('vault.delete.note')}</p>
      </div>
    </Dialog>
  )
}
