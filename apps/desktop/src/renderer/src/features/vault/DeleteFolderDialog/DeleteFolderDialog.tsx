import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { SecretsCode } from '@shared/secrets'

import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import { useVaultActions } from '../vault.queries'
import { useVaultStore } from '../vault.store'
import styles from './DeleteFolderDialog.module.scss'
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
    <Dialog
      open
      title={t('vault.folders.deleteTitle')}
      onSubmit={() => void handleConfirm()}
      onClose={close}
      actions={
        <>
          <Button type="button" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger" disabled={actions.isBusy}>
            {t('vault.folders.deleteSubmit')}
          </Button>
        </>
      }>
      <div className={styles.question}>
        <div className={styles.subject}>{folder.name}</div>
        <p className={styles.note}>
          {t('vault.folders.deleteNote', { section: t(`vault.sections.${folder.scope}`) })}
        </p>
        {error && <p className={styles.failure}>{t(`vault.codes.${error}`)}</p>}
      </div>
    </Dialog>
  )
}
