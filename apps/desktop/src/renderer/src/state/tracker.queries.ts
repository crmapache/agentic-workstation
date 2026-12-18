import type { TrackerBoard } from '@shared/tracker'
import type { Project } from '@shared/workspace'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { QUERY_KEYS } from './query-keys'

/**
 * Доска трекера открытого проекта (ADR 0101). Владелец - главный процесс; первый взгляд
 * заводит доску, если её не было. Ключ - путь проекта, запрос - по id открытой вкладки.
 */
export const useTrackerBoard = (project: Project | null) =>
  useQuery({
    queryKey: QUERY_KEYS.trackerBoard(project?.rootPath ?? ''),
    queryFn: () => invoke('tracker:board', { projectId: project?.id ?? '' }),
    enabled: project !== null,
    staleTime: Infinity,
  })

/**
 * Комментарии карточки открытого проекта (ADR 0236). Владелец - главный процесс; в доску они не
 * входят, поэтому каждая перемена доски перечитывает их (useTrackerSync). null - карточки уже нет.
 */
export const useCardComments = (project: Project | null, cardId: string) =>
  useQuery({
    queryKey: QUERY_KEYS.trackerComments(project?.rootPath ?? '', cardId),
    queryFn: () => invoke('tracker:comments', { projectId: project?.id ?? '', cardId }),
    enabled: project !== null,
    staleTime: Infinity,
  })

/**
 * Картинка файла комментария (ADR 0236): превью или целиком. Главный процесс качает файл из
 * облака, если его здесь нет; байты файла не меняются, поэтому картинка держится, пока жив кэш.
 * null - не картинка, не достать или файл ещё едет с другого компьютера.
 */
export const useTrackerFilePreview = (
  project: Project | null,
  fileId: string,
  whole: boolean,
  enabled = true,
) =>
  useQuery({
    queryKey: QUERY_KEYS.trackerFilePreview(fileId, whole),
    queryFn: () => invoke('tracker:filePreview', { projectId: project?.id ?? '', fileId, whole }),
    enabled: project !== null && enabled,
    // Отказ (сеть, файл ещё не доехал) не держится: следующий взгляд спросит снова.
    staleTime: (query) => (query.state.data ? Infinity : 0),
  })

/**
 * Подписка трекера, одна на окно: доска - в кэш, комментарии проекта перечитываются - их в
 * событии нет, а перемена доски бывает и их переменой (новый комментарий, файл доехал).
 */
export const useTrackerSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('tracker:changed', (board) => {
    queryClient.setQueryData<TrackerBoard>(QUERY_KEYS.trackerBoard(board.projectPath), board)
    void queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.trackerCommentsOf(board.projectPath),
    })
  })
}
