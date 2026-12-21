import { lazy } from 'react'
import { Star, Files, FileDiff } from 'lucide-react'

import { SIDE_VIEW_IDS } from '../../state/layout.constants'
import type { SideViewId } from '../../state/layout.types'
import type { ViewDescriptor } from './views.types'

/**
 * Виды левой панели (зона 5). Новый вид: id в SIDE_VIEW_IDS (порядок иконок зоны 2, из него
 * тип), компонент в своей фиче, строка в этой таблице - без неё не соберётся. Компонент грузится
 * лениво - пока вид не открыли, его код не тянется в окно.
 */
const SIDE_VIEW_PARTS: Record<SideViewId, Omit<ViewDescriptor<SideViewId>, 'id'>> = {
  files: {
    icon: Files,
    labelKey: 'sideViews.files',
    Component: lazy(() =>
      import('../../features/file-tree/FileTreeView/FileTreeView').then((module) => ({
        default: module.FileTreeView,
      })),
    ),
  },
  changes: {
    icon: FileDiff,
    labelKey: 'sideViews.changes',
    Component: lazy(() =>
      import('../../features/git/ChangesView/ChangesView').then((module) => ({
        default: module.ChangesView,
      })),
    ),
  },
  favorites: {
    icon: Star,
    labelKey: 'sideViews.favorites',
    Component: lazy(() =>
      import('../../features/file-tree/FavoritesView/FavoritesView').then((module) => ({
        default: module.FavoritesView,
      })),
    ),
  },
}

/** Виды левой панели в порядке иконок зоны 2 (SIDE_VIEW_IDS). */
export const SIDE_VIEWS: readonly ViewDescriptor<SideViewId>[] = SIDE_VIEW_IDS.map((id) => ({
  id,
  ...SIDE_VIEW_PARTS[id],
}))
