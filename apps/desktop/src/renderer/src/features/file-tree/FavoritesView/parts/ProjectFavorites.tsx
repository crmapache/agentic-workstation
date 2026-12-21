import { useEffect } from 'react'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'

import type { ProjectFavoritesProps } from '../FavoritesView.types'
import { useFavorites } from '../../favorites.queries'
import { selectOpened } from '../../file-effects'
import { favoriteRow, favoritesTreeId } from '../../tree-rows.utils'
import { useTreeSelectionStore } from '../../tree-selection.store'
import { FileTreeNode } from '../../FileTreeNode/FileTreeNode'
import { CollapseAllButton } from '../../FileTreeView/parts/CollapseAllButton'
import { TreePane } from '../../FileTreeView/parts/TreePane'
import { splitPath } from '../../../../lib/path.utils'
import { useSelectedPath } from '../../../../state/selection.store'

/**
 * Избранное проекта теми же строками, что дерево файлов: папка раскрывается на месте, файл
 * открывается нажатием, меню, клавиши и перетаскивание - те же (TreePane). Отмеченное из разных
 * папок различает папка за именем. Отмеченного нет на диске (другая ветка, корзина) - в списке его
 * нет, а пустой список говорит, что оно вернётся.
 */
export const ProjectFavorites = ({ project }: ProjectFavoritesProps) => {
  const { t } = useTranslation()
  const { data } = useFavorites(project.id)
  const opened = useSelectedPath(project.id)
  const treeId = favoritesTreeId(project.id)
  const isLoaded = data !== undefined
  const isMissing = (data?.missing.length ?? 0) > 0

  // Отметку сняли (здесь или в дереве файлов) - её строки не остаются в выделении невидимками.
  useEffect(() => {
    if (!data) return

    const roots = data.entries.map(({ relativePath }) => favoriteRow(relativePath))

    useTreeSelectionStore.getState().keepFavorites(treeId, roots)
  }, [data, treeId])

  // Открыли файл (вкладкой, поиском, ссылкой) - выделена его строка, как в дереве файлов. Список
  // ещё читается - ждём его: до него строк нет.
  useEffect(() => {
    if (isLoaded) selectOpened(project.id, opened)
  }, [isLoaded, opened, project.id])

  // Без папок раскрывать нечего - файлы встают к краю, как в корне дерева.
  const flat = !data?.entries.some(({ kind }) => kind === 'directory')

  return (
    <TreePane
      place={{ ...project, treeId }}
      header={
        <PageHeader
          size="sm"
          title={t('sideViews.favorites')}
          actions={<CollapseAllButton treeId={treeId} />}
        />
      }>
      {data?.entries.length === 0 && (
        <EmptyState
          icon={Star}
          title={t(isMissing ? 'favorites.missingTitle' : 'favorites.emptyTitle')}
          description={t(isMissing ? 'favorites.missingText' : 'favorites.emptyText')}
        />
      )}
      {data?.entries.map((entry, index) => (
        <FileTreeNode
          key={entry.relativePath}
          projectId={project.id}
          treeId={treeId}
          row={favoriteRow(entry.relativePath)}
          entry={entry}
          depth={0}
          flat={flat}
          tabStop={index === 0}
          place={splitPath(entry.relativePath).folder}
        />
      ))}
    </TreePane>
  )
}
