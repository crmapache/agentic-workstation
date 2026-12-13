import type { FileMove } from '@shared/file-ops'
import type { DirectoryEntry } from '@shared/fs'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { isInsideAny } from '../../lib/path.utils'
import { QUERY_KEYS } from '../../state/query-keys'
import { symlinkedFolders } from './file-tree.utils'

/**
 * Содержимое одного каталога проекта. Читается при раскрытии папки, один раз: когда на
 * диске что-то появится или пропадёт, главный процесс скажет (fs:changed), и
 * useDirectorySync сбросит кэш этой папки.
 */
export const useDirectory = (projectId: string, relativePath: string) =>
  useQuery({
    queryKey: QUERY_KEYS.directory(projectId, relativePath),
    queryFn: () => invoke('fs:readDirectory', { projectId, relativePath }),
    staleTime: Infinity,
  })

/**
 * Изменения на диске - перечитать папки, где они случились: раскрытые перечитаются
 * сразу, свёрнутые - когда их раскроют. Со всем, что под ними, перечитываются:
 * переименованные (macOS говорит только о самой папке, а кэш её подпапок - по старому
 * месту, и после переименования туда и обратно показал бы прежнее) и папки-ссылки
 * (macOS сообщает о настоящем пути цели, не о ссылке). null - перечитать все папки
 * проекта. Подключается один раз, в корне окна.
 */
export const useDirectorySync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('fs:changed', ({ projectId, directories, renamed }) => {
    const projectKey = QUERY_KEYS.projectDirectories(projectId)

    if (directories === null) {
      void queryClient.invalidateQueries({ queryKey: projectKey })

      return
    }

    // Поменялось только содержимое файлов - списки папок прежние, это дело редактора.
    if (directories.length === 0 && renamed.length === 0) return

    for (const directory of directories) {
      void queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.directory(projectId, directory),
        exact: true,
      })
    }

    const listings = queryClient
      .getQueriesData<DirectoryEntry[]>({ queryKey: projectKey })
      .map(([, entries]) => entries)
    const subtrees = [...renamed, ...symlinkedFolders(listings)]

    if (subtrees.length === 0) return

    void queryClient.invalidateQueries({
      queryKey: projectKey,
      predicate: ({ queryKey: [, , , relativePath] }) =>
        typeof relativePath === 'string' && isInsideAny(relativePath, subtrees),
    })
  })
}

/**
 * Ссылки на то, что переносят, - для переключателя «Update references»: где и сколько. Ищет
 * главный процесс по текущему диску; перенос переищет их сам. null - искать нечего.
 */
export const useFileReferences = (projectId: string, moves: FileMove[] | null) =>
  useQuery({
    queryKey: QUERY_KEYS.fileReferences(projectId, JSON.stringify(moves ?? [])),
    queryFn: () => invoke('files:references', { projectId, moves: moves ?? [] }),
    enabled: moves !== null && moves.length > 0,
    staleTime: 0,
    gcTime: 0,
  })

/**
 * Что лежит в системном буфере - пока открыто меню дерева: «Вставить» гаснет, когда вставлять
 * нечего. Спрашивается на каждое открытие: буфер меняют и другие программы.
 */
export const useFileClipboard = (projectId: string, enabled: boolean) =>
  useQuery({
    queryKey: QUERY_KEYS.fileClipboard(projectId),
    queryFn: () => invoke('files:clipboard', { projectId }),
    enabled,
    staleTime: 0,
    gcTime: 0,
  })
