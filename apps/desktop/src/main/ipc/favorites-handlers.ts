import type { FavoritesInvokeContract } from '@shared/ipc/favorites.contract'

import type { FavoritesService } from '../favorites/favorites-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { InvokeHandlers } from './handle'
import { assertFlag, assertPaths } from './validate'
import { projectRootOf } from './workspace-handlers'

/** Каналы избранного: проект - только открытый, пути проверяет сервис. */
export const createFavoritesHandlers = (
  workspace: WorkspaceService,
  favorites: FavoritesService,
): Pick<InvokeHandlers, keyof FavoritesInvokeContract> => ({
  'favorites:get': ({ projectId }) => favorites.list(projectRootOf(workspace, projectId)),
  'favorites:set': ({ projectId, paths, favorite }) =>
    favorites.set(
      projectRootOf(workspace, projectId),
      assertPaths(paths, 'paths'),
      assertFlag(favorite, 'favorite'),
    ),
})
