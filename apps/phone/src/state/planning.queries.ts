import { useQuery, skipToken, keepPreviousData } from '@tanstack/react-query'

import type {
  CalendarWire,
  TrackerCardWire,
  TrackerBoardWire,
  TrackerTasksWire,
  PlanningRevisions,
} from '@agentic-workstation/remote-protocol/planning-wire-types'

import { useClient } from '../lib/client'
import { commandData } from './command-data'
import { queryKeys } from './query-keys'
import { useInventory } from './remote.queries'

/**
 * Календарь и трекер машины (ADR 0232) - командами, когда экран открыт. Зеркалом IDE их не шлёт:
 * в инвентаре только номера версий, и сменившийся номер - новый ключ запроса, экран перечитывает
 * сам. Пока идёт новый, на экране прежний ответ (placeholder), а не пустота.
 */

/** Номера версий календаря и трекера; null - IDE старше и их телефону не даёт. */
export const usePlanningRevisions = (agentId: string | null): PlanningRevisions | null =>
  useInventory(agentId ?? '').data?.planning ?? null

/** Встречи периода [from, to) с накладками и источниками. */
export const useCalendar = (agentId: string, from: number, to: number) => {
  const client = useClient()
  const revisions = usePlanningRevisions(agentId)

  return useQuery({
    queryKey: queryKeys.calendar(agentId, from, to, revisions?.calendar ?? -1),
    queryFn: revisions
      ? async (): Promise<CalendarWire> =>
          await commandData(client, agentId, 'calendar.events', { from, to })
      : skipToken,
    placeholderData: keepPreviousData,
  })
}

/** Доска проекта IDE; пустая - доски у проекта нет. */
export const useTrackerBoard = (agentId: string, projectKey: string) => {
  const client = useClient()
  const revisions = usePlanningRevisions(agentId)

  return useQuery({
    queryKey: queryKeys.trackerBoard(agentId, projectKey, revisions?.tracker ?? -1),
    queryFn: revisions
      ? async (): Promise<TrackerBoardWire> =>
          await commandData(client, agentId, 'tracker.board', { projectKey })
      : skipToken,
    placeholderData: keepPreviousData,
  })
}

/**
 * id карточек доски проекта по номеру - для ссылок в разговоре (ADR 0313). projectKey пуст - разговора
 * ещё нет, запроса тоже. IDE старше команды отказывает: ссылок нет, номера остаются текстом.
 */
export const useCardNumbers = (agentId: string, projectKey: string) => {
  const client = useClient()
  const revisions = usePlanningRevisions(agentId)

  return useQuery({
    queryKey: queryKeys.trackerNumbers(agentId, projectKey, revisions?.tracker ?? -1),
    queryFn:
      revisions && projectKey
        ? async (): Promise<ReadonlyMap<number, string>> => {
            const { cards } = await commandData(client, agentId, 'tracker.numbers', { projectKey })

            return new Map(cards.map(({ number, id }) => [number, id]))
          }
        : skipToken,
    placeholderData: keepPreviousData,
  })
}

/** Карточка целиком; cardId пуст - карточки ещё нет (новая с телефона, ADR 0259), запроса нет. */
export const useTrackerCard = (agentId: string, projectKey: string, cardId: string) => {
  const client = useClient()
  const revisions = usePlanningRevisions(agentId)

  return useQuery({
    queryKey: queryKeys.trackerCard(agentId, projectKey, cardId, revisions?.tracker ?? -1),
    queryFn:
      revisions && cardId
        ? async (): Promise<TrackerCardWire> =>
            await commandData(client, agentId, 'tracker.card', { projectKey, cardId })
        : skipToken,
    placeholderData: keepPreviousData,
  })
}

/**
 * Открытые задачи всех досок машины. Ими живёт и счётчик на вкладке Tasks, поэтому agentId может
 * не быть (IDE ещё не спарена) - тогда запроса нет.
 */
export const useTrackerTasks = (agentId: string | null) => {
  const client = useClient()
  const revisions = usePlanningRevisions(agentId)

  return useQuery({
    queryKey: queryKeys.trackerTasks(agentId ?? '', revisions?.tracker ?? -1),
    queryFn:
      agentId && revisions
        ? async (): Promise<TrackerTasksWire> =>
            await commandData(client, agentId, 'tracker.tasks', {})
        : skipToken,
    placeholderData: keepPreviousData,
  })
}
