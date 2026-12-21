import { useEffect } from 'react'

import type { ProjectTreeProps } from '../FileTreeView.types'
import { useTreeSelectionStore } from '../../tree-selection.store'
import { DirectoryChildren } from '../../FileTreeNode/parts/DirectoryChildren'
import { isOutsidePath } from '../../../../lib/path.utils'
import { useSelectedPath } from '../../../../state/selection.store'
import { TreeHeader } from './TreeHeader'
import { TreePane } from './TreePane'

/**
 * Дерево всех файлов проекта (ADR 0189). Файл, открытый в редакторе, - выделенная строка, как в
 * WebStorm.
 */
export const ProjectTree = ({ project }: ProjectTreeProps) => {
  const opened = useSelectedPath(project.id)

  // Открыли файл (вкладкой, поиском, ссылкой) - выделена его строка, как в WebStorm.
  useEffect(() => {
    if (opened !== undefined && !isOutsidePath(opened)) {
      useTreeSelectionStore.getState().select(project.id, [opened])
    }
  }, [opened, project.id])

  return (
    <TreePane
      place={{ ...project, treeId: project.id }}
      header={<TreeHeader projectId={project.id} />}>
      <DirectoryChildren
        projectId={project.id}
        treeId={project.id}
        relativePath=""
        row=""
        depth={0}
      />
    </TreePane>
  )
}
