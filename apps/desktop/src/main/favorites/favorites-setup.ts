import { join } from 'node:path'

import { broadcast } from '../ipc/broadcast'
import { JsonFile } from '../storage/json-file'
import type { WorkspaceService } from '../workspace/workspace-service'
import { FavoritesService } from './favorites-service'
import type { FavoritesState } from './favorites-state'

/**
 * Избранное проектов (ADR 0266) - один сервис на IDE: о переносах ему говорят дерево и локальная
 * история, поэтому поднимается раньше их обоих.
 */
export const startFavorites = (
  userData: string,
  workspace: WorkspaceService,
): Promise<FavoritesService> =>
  FavoritesService.load(
    new JsonFile<FavoritesState>(join(userData, 'favorites.json')),
    (root, favorites) => {
      for (const { id, rootPath } of workspace.getState().projects) {
        if (rootPath === root) broadcast('favorites:changed', { projectId: id, favorites })
      }
    },
  )
