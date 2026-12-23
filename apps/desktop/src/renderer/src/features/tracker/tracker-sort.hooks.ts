import type { TrackerSorting } from '@shared/tracker-sort'
import { useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'
import { useTrackerSortings } from '../../state/tracker.queries'
import { useWorkspace, useActiveProject } from '../../state/workspace.queries'
import { useTrackerStore } from './tracker.store'

/**
 * Сортировка задач группы ИИ (ADR 0275): что с ней сейчас (null - не идёт и не отказывала) и
 * действия. Ведёт её главный процесс: окно можно закрыть или уйти в другой проект.
 */
export const useGroupSorting = (groupId: string) => {
  const project = useActiveProject()
  const queryClient = useQueryClient()
  const { data } = useTrackerSortings()
  const sorting = data?.find((one) => one.groupId === groupId) ?? null
  const put = (sortings: TrackerSorting[]) =>
    queryClient.setQueryData(QUERY_KEYS.trackerSortings, sortings)

  return {
    sorting,
    start: async () => {
      if (project) put(await invoke('tracker:sort', { projectId: project.id, groupId }))
    },
    retry: async () => {
      if (sorting) put(await invoke('tracker:retrySort', { sortingId: sorting.id }))
    },
    /** Отменить идущую или убрать отказ. */
    drop: async () => {
      if (sorting) put(await invoke('tracker:dropSort', { sortingId: sorting.id }))
    },
  }
}

/**
 * Группа отсортирована: в углу - почему порядок такой и «Undo» (или что он уже был верным).
 * Подписка одна на окно (MainProcessSync): к ответу человек мог уйти в другой вид. Проект закрыли -
 * возвращать порядок негде, и сообщения нет.
 */
export const useTrackerSortedSync = () => {
  const { data } = useWorkspace()

  useIpcEvent('tracker:sorted', ({ projectPath, title, why, undo }) => {
    const project = data?.projects.find((one) => one.rootPath === projectPath)

    if (project)
      useTrackerStore
        .getState()
        .offerUndo({ kind: 'sort', title, why, op: undo, projectId: project.id })
  })
}
