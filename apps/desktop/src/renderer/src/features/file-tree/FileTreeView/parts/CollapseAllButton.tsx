import { ChevronsDownUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { IconButton } from '@agentic-workstation/ui/IconButton'

import type { CollapseAllButtonProps } from '../FileTreeView.types'
import { useFileTreeStore } from '../../file-tree.store'

/** «Collapse All» в шапке дерева файлов и избранного; сворачивать нечего - погашена. */
export const CollapseAllButton = ({ treeId }: CollapseAllButtonProps) => {
  const { t } = useTranslation()
  const hasExpanded = useFileTreeStore(
    (state) => (state.expandedByProject[treeId]?.length ?? 0) > 0,
  )
  const collapseAll = useFileTreeStore((state) => state.collapseAll)

  const handleClick = () => collapseAll(treeId)

  return (
    <IconButton
      icon={ChevronsDownUp}
      size="sm"
      label={t('fileTree.header.collapseAll')}
      disabled={!hasExpanded}
      onClick={handleClick}
    />
  )
}
