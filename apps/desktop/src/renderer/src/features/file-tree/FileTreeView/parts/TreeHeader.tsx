import { LocateFixed } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'

import type { TreeHeaderProps } from '../FileTreeView.types'
import { useFileTreeStore } from '../../file-tree.store'
import { isOutsidePath } from '../../../../lib/path.utils'
import { useSelectedPath } from '../../../../state/selection.store'
import { CollapseAllButton } from './CollapseAllButton'

/**
 * Шапка дерева, как ряд окна Project в WebStorm: «Select Opened File» - раскрыть папки до
 * файла в редакторе и показать его строку (файла нет или он вне проекта - кнопка погашена),
 * «Collapse All» - свернуть все папки.
 */
export const TreeHeader = ({ projectId }: TreeHeaderProps) => {
  const { t } = useTranslation()
  const opened = useSelectedPath(projectId)
  const revealPath = useFileTreeStore((state) => state.revealPath)
  const inProject = opened !== undefined && !isOutsidePath(opened)

  const handleSelectOpened = () => {
    if (opened !== undefined && inProject) revealPath(projectId, opened)
  }

  return (
    <PageHeader
      size="sm"
      title={t('sideViews.files')}
      actions={
        <>
          <IconButton
            icon={LocateFixed}
            size="sm"
            label={t('fileTree.header.selectOpened')}
            disabled={!inProject}
            onClick={handleSelectOpened}
          />
          <CollapseAllButton treeId={projectId} />
        </>
      }
    />
  )
}
