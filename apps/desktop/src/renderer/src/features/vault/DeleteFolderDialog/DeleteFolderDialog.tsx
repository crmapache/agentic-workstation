import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SecretsCode } from '@shared/secrets'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import { useVaultActions } from '../vault.queries'
import { useVaultStore } from '../vault.store'
import type { DeleteFolderDialogProps } from './DeleteFolderDialog.types'

/**
 * «Delete this folder?»: записи папки не удаляются, а остаются в своём разделе без папки - вопрос
 * говорит это прямо, чтобы удаление папки не читалось как удаление паролей.
 */
export const DeleteFolderDialog = ({ folder }: DeleteFolderDialogProps) => {
  const { t } = useTranslation()
  const close = useVaultStore((store) => store.close)
  const actions = useVaultActions()
  const [error, setError] = useState<SecretsCode | null>(null)

  const handleConfirm = async () => {
    if (actions.isBusy) return

    const result = await actions.removeFolder(folder.id)

    if (result.ok) close()
    else setError(result.code)
  }

  return (
    <ConfirmDialog
      open
      title={t('vault.folders.deleteTitle')}
      subject={folder.name}
      note={t('vault.folders.deleteNote', { section: t(`vault.sections.${folder.scope}`) })}
      cancelLabel={t('common.cancel')}
      confirmLabel={t('vault.folders.deleteSubmit')}
      confirmDisabled={actions.isBusy}
      error={error ? t(`vault.codes.${error}`) : undefined}
      onConfirm={() => void handleConfirm()}
      onClose={close}
    />
  )
}
