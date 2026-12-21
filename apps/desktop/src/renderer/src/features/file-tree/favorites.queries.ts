import type { ProjectFavorites } from '@shared/favorites'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'

const favoritesQuery = (projectId: string) => ({
  queryKey: QUERY_KEYS.favorites(projectId),
  queryFn: () => invoke('favorites:get', { projectId }),
  staleTime: Infinity,
})

/** Избранное проекта (ADR 0266): отмеченные файлы и папки, что сейчас есть на диске. */
export const useFavorites = (projectId: string) => useQuery(favoritesQuery(projectId))

/**
 * Пути всех отметок, и пропавших с диска, - какими окно знает их в момент вызова: действие над
 * файлами закончилось, а список ещё не перечитан.
 */
export const useFavoriteMarks = (projectId: string) => {
  const queryClient = useQueryClient()

  return (): string[] => {
    const favorites = queryClient.getQueryData<ProjectFavorites>(QUERY_KEYS.favorites(projectId))

    return favorites
      ? [...favorites.entries.map(({ relativePath }) => relativePath), ...favorites.missing]
      : []
  }
}

const isMarked = (favorites: ProjectFavorites, path: string) =>
  favorites.entries.some(({ relativePath }) => relativePath === path)

/** Отмечена ли строка: она подписана только на себя, и чужая отметка её не перерисует. */
export const useIsFavorite = (projectId: string, path: string): boolean =>
  useQuery({
    ...favoritesQuery(projectId),
    select: (favorites) => isMarked(favorites, path),
  }).data ?? false

/** Отметить набор или снять отметку; ответ - избранное целиком - сразу в кэш. */
export const useSetFavorite = (projectId: string) => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (change: { paths: string[]; favorite: boolean }) =>
      invoke('favorites:set', { projectId, ...change }),
    onSuccess: (favorites) => queryClient.setQueryData(QUERY_KEYS.favorites(projectId), favorites),
  })
}

/**
 * Держит избранное в синхроне: отметка уехала за файлом - главный процесс шлёт список, что-то
 * появилось или пропало на диске - список перечитывается (пропавшее скрывается, вернувшееся - снова
 * в нём). Подключается один раз, в корне окна.
 */
export const useFavoritesSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('favorites:changed', ({ projectId, favorites }) => {
    queryClient.setQueryData(QUERY_KEYS.favorites(projectId), favorites)
  })
  useIpcEvent('fs:changed', ({ projectId, directories, renamed }) => {
    if (directories?.length === 0 && renamed.length === 0) return

    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.favorites(projectId) })
  })
}
