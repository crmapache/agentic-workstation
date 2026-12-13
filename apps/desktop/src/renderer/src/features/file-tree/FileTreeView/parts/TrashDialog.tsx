import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import styles from '../FileTreeView.module.scss'
import type { TrashDialogProps } from '../FileTreeView.types'
import { trashNoteKey } from '../FileTreeView.utils'
import { useFileActions } from '../../file-actions.hooks'
import { splitPath } from '../../../../lib/path.utils'
import { IS_MAC } from '../../../../lib/platform'

/**
 * «Move to Trash?» - в корзину системы, а не насовсем: вернуть можно отменой (⌘Z) или из
 * Finder. Набор - числом, одно место - именем.
 */
export const TrashDialog = ({ project, paths, isDirectory, onClose }: TrashDialogProps) => {
  const { t } = useTranslation()
  const { trash } = useFileActions(project)
  const [single] = paths

  const handleSubmit = () => {
    onClose()
    trash.mutate(paths)
  }

  return (
    <Dialog
      open
      title={t(IS_MAC ? 'fileTree.trash.title' : 'fileTree.trash.titleWindows')}
      onSubmit={handleSubmit}
      onClose={onClose}
      actions={
        <>
          <Button type="button" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger">
            {t(IS_MAC ? 'fileTree.trash.submit' : 'fileTree.trash.submitWindows')}
          </Button>
        </>
      }>
      <div className={styles.dialogBody}>
        <div className={styles.dialogSubject}>
          {paths.length === 1 && single !== undefined
            ? splitPath(single).name
            : t('fileTree.trash.items', { count: paths.length })}
        </div>
        <p className={styles.dialogNote}>{t(trashNoteKey(paths.length, isDirectory))}</p>
      </div>
    </Dialog>
  )
}
