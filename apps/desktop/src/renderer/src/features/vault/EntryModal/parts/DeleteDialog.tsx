import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import type { DeleteDialogProps } from '../EntryModal.types'

/**
 * «Delete this entry?» перед удалением записи: вернуть её нечем, поэтому вопрос называет запись.
 * Кнопка удаления красная и не в фокусе: Enter сразу после нажатия запись не сотрёт.
 */
export const DeleteDialog = ({ open, title, onCancel, onConfirm }: DeleteDialogProps) => {
  const { t } = useTranslation()

  return (
    <ConfirmDialog
      open={open}
      title={t('vault.delete.title')}
      subject={title}
      note={t('vault.delete.note')}
      cancelLabel={t('common.cancel')}
      confirmLabel={t('vault.delete.submit')}
      onConfirm={onConfirm}
      onClose={onCancel}
    />
  )
}
