import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { FileOpCode } from '@shared/file-ops'

import { Button } from '@agentic-workstation/ui/Button'
import { Dialog } from '@agentic-workstation/ui/Dialog'

import styles from '../FileTreeView.module.scss'
import type { MoveDialogProps } from '../FileTreeView.types'
import { useFileActions } from '../../file-actions.hooks'
import { splitPath } from '../../../../lib/path.utils'
import { ReferencesSwitch } from './ReferencesSwitch'

/**
 * Вставка вырезанного и строки, брошенные в папку, - перенос, как Move в WebStorm: куда, и переписать ли импорты и ссылки -
 * и на сами файлы, и их собственные пути, ведь они теперь лежат в другой папке.
 */
export const MoveDialog = ({ project, moves, label, onClose }: MoveDialogProps) => {
  const { t } = useTranslation()
  const { move: moveAction } = useFileActions(project)
  const [update, setUpdate] = useState(true)
  const [error, setError] = useState<FileOpCode | null>(null)
  const [first] = moves
  const folder = splitPath(first?.to ?? '').folder || '/'

  const handleSubmit = () => {
    if (moveAction.isPending) return

    moveAction.mutate(
      { moves, update, label },
      {
        onSuccess: (outcome) => {
          if (!outcome.ok) return setError(outcome.code)

          onClose()
        },
      },
    )
  }

  return (
    <Dialog
      open
      title={
        moves.length === 1
          ? t('fileTree.move.title', { name: splitPath(first?.from ?? '').name })
          : t('fileTree.move.titleMany', { count: moves.length })
      }
      onSubmit={handleSubmit}
      onClose={onClose}
      actions={
        <>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={moveAction.isPending}>
            {t('fileTree.move.submit')}
          </Button>
        </>
      }>
      <div className={styles.dialogBody}>
        <p className={styles.dialogNote}>{t('fileTree.move.into', { folder })}</p>
        <ReferencesSwitch
          projectId={project.id}
          moves={moves}
          checked={update}
          onChange={setUpdate}
        />
        {error && <p className={styles.dialogError}>{t(`fileTree.errors.${error}`)}</p>}
      </div>
    </Dialog>
  )
}
