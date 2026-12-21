import { FolderOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { useActiveProject } from '../../../state/workspace.queries'
import { ProjectFavorites } from './parts/ProjectFavorites'

/**
 * Вид «Favorites» левой панели: файлы и папки активного проекта, отмеченные человеком (ADR 0266).
 * Отмечают их меню правой кнопки в дереве файлов, снимают - там же или здесь.
 */
export const FavoritesView = () => {
  const { t } = useTranslation()
  const project = useActiveProject()

  if (!project) {
    return (
      <EmptyState
        icon={FolderOpen}
        title={t('fileTree.noProjectTitle')}
        description={t('favorites.noProjectText')}
      />
    )
  }

  return <ProjectFavorites key={project.id} project={project} />
}
