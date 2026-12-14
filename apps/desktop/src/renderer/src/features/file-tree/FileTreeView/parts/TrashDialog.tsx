import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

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
    <ConfirmDialog
      open
      title={t(IS_MAC ? 'fileTree.trash.title' : 'fileTree.trash.titleWindows')}
      subject={
        paths.length === 1 && single !== undefined
          ? splitPath(single).name
          : t('fileTree.trash.items', { count: paths.length })
      }
      subjectCode
      note={t(trashNoteKey(paths.length, isDirectory))}
      cancelLabel={t('common.cancel')}
      confirmLabel={t(IS_MAC ? 'fileTree.trash.submit' : 'fileTree.trash.submitWindows')}
      onConfirm={handleSubmit}
      onClose={onClose}
    />
  )
}
