import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SecretsCode } from '@shared/secrets'
import { SECRET_LIMITS } from '@shared/secrets'

import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'
import { TextField } from '@agentic-workstation/ui/TextField'

import { useVaultActions } from '../vault.queries'
import { useVaultStore } from '../vault.store'
import type { FolderDialogProps } from './FolderDialog.types'

/**
 * Имя папки: новой в разделе или прежней. Отказ главного процесса (имя занято, папку удалили на
 * другом компьютере) встаёт под полем, удача закрывает окно.
 */
export const FolderDialog = ({ scope, folder }: FolderDialogProps) => {
  const { t } = useTranslation()
  const close = useVaultStore((store) => store.close)
  const actions = useVaultActions()
  const [name, setName] = useState(folder?.name ?? '')
  const [error, setError] = useState<SecretsCode | null>(null)
  const canSubmit = name.trim() !== '' && !actions.isBusy

  const handleChange = (value: string) => {
    setName(value)
    setError(null)
  }

  const handleSubmit = async () => {
    if (!canSubmit) return

    const result = await actions.saveFolder({ id: folder?.id ?? null, scope, name })

    if (result.ok) close()
    else setError(result.code)
  }

  return (
    <Dialog
      open
      title={folder ? t('vault.folders.renameTitle') : t('vault.folders.newTitle')}
      onSubmit={() => void handleSubmit()}
      onClose={close}
      actions={
        <>
          <Button variant="ghost" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={!canSubmit}>
            {folder ? t('vault.folders.save') : t('vault.folders.create')}
          </Button>
        </>
      }>
      <TextField
        label={t('vault.folders.name')}
        placeholder={t('vault.folders.namePlaceholder')}
        value={name}
        maxLength={SECRET_LIMITS.folderName}
        error={error ? t(`vault.codes.${error}`) : undefined}
        onChange={handleChange}
      />
    </Dialog>
  )
}
