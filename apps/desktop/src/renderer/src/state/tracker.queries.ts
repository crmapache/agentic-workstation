import type { TrackerBoard } from '@shared/tracker'
import type { NumberedCard } from '@shared/tracker-card-numbers'
import type { TrackerSorting } from '@shared/tracker-sort'
import type { Project } from '@shared/workspace'
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { QUERY_KEYS } from './query-keys'

/** Сколько помнить найденное по прежним запросам: стёр букву - ответ уже есть. */
const SEARCH_KEEP_MS = 60_000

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

/** Индекс строится раз на список, а не на каждый номер в ленте: select у наблюдателей свой. */
const indexes = new WeakMap<readonly NumberedCard[], ReadonlyMap<number, NumberedCard>>()

// Вне хука: React Query пересчитывает select только на новых данных.
const byNumber = (cards: NumberedCard[]): ReadonlyMap<number, NumberedCard> => {
  const index = indexes.get(cards) ?? new Map(cards.map((card) => [card.number, card]))

  indexes.set(cards, index)

  return index
}

/**
 * Карточки доски проекта по номеру (ADR 0313): по ним «#702» в чате становится ссылкой. Доску проекту
 * не заводит. Перечитывается на каждую перемену трекера (useTrackerSync).
 */
export const useCardNumbers = (project: Project | null) =>
  useQuery({
    queryKey: QUERY_KEYS.trackerNumbers(project?.rootPath ?? ''),
    queryFn: () => invoke('tracker:cardNumbers', { projectId: project?.id ?? '' }),
    enabled: project !== null,
    staleTime: Infinity,
    select: byNumber,
  })

/**
 * Карточка или группа по адресу из чата (ADR 0317), с доски любого проекта; null - её нет.
 * Перечитывается на каждую перемену трекера (useTrackerSync).
 */
export const useTrackerSpot = (project: Project | null, id: string) =>
  useQuery({
    queryKey: QUERY_KEYS.trackerSpot(project?.rootPath ?? '', id),
    queryFn: () => invoke('tracker:spot', { projectId: project?.id ?? '', id }),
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
 * Карточки доски по запросу (ADR 0264). Пока ответ на новую букву едет, стоит прежний - query в нём
 * говорит, чей он. Перемена доски перечитывает найденное (useTrackerSync).
 */
export const useTrackerSearch = (project: Project, query: string) =>
  useQuery({
    queryKey: QUERY_KEYS.trackerSearch(project.rootPath, query),
    queryFn: async () => ({
      query,
      ...(await invoke('tracker:search', { projectId: project.id, query })),
    }),
    enabled: query !== '',
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    gcTime: SEARCH_KEEP_MS,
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

/** Сортировки групп ИИ (ADR 0275), которые идут или отказали, - всех проектов. */
export const useTrackerSortings = () =>
  useQuery({
    queryKey: QUERY_KEYS.trackerSortings,
    queryFn: () => invoke('tracker:sortings'),
    staleTime: Infinity,
  })

/**
 * Подписка трекера, одна на окно: доска и сортировки - в кэш, комментарии проекта и найденное поиском
 * перечитываются - их в событии нет, а перемена доски бывает и их переменой (новый комментарий,
 * файл доехал).
 */
export const useTrackerSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('tracker:changed', (board) => {
    queryClient.setQueryData<TrackerBoard>(QUERY_KEYS.trackerBoard(board.projectPath), board)
    void queryClient.invalidateQueries({
      queryKey: QUERY_KEYS.trackerCommentsOf(board.projectPath),
    })
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trackerSearchOf(board.projectPath) })
  })
  useIpcEvent('tracker:touched', () => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trackerNumbersAll })
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.trackerSpotsAll })
  })
  useIpcEvent('tracker:sortingsChanged', (sortings) =>
    queryClient.setQueryData<TrackerSorting[]>(QUERY_KEYS.trackerSortings, sortings),
  )
}
