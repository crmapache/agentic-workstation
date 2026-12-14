import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import type { RemoveDialogProps } from '../ConnectionsScreen.types'

/** Убрать подключение: его модели уходят из меню, ключ стирается с этого компьютера. */
export const RemoveConnectionDialog = ({ connection, onConfirm, onClose }: RemoveDialogProps) => {
  const { t } = useTranslation()

  return (
    <ConfirmDialog
      open={connection !== null}
      title={t('openModels.connections.removeTitle', { name: connection?.label ?? '' })}
      note={t('openModels.connections.removeText')}
      cancelLabel={t('openModels.connections.dialog.cancel')}
      confirmLabel={t('openModels.connections.remove')}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  )
}
