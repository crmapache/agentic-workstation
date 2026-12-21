import { useQuery, skipToken, keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'

import type { StepLogWire } from '@agentic-workstation/remote-protocol/scenario-wire-types'
import type { TasksWire, TaskRunWire } from '@agentic-workstation/remote-protocol/task-wire-types'

import { useClient } from '../lib/client'
import { commandData } from './command-data'
import { useDesk } from './desk.queries'
import { queryKeys } from './query-keys'

/**
 * Задания по расписанию и их прогоны (ADR 0259) - командами, когда экран открыт. Зеркалом IDE их
 * не шлёт: в инвентаре только номер перемены заданий, и сменившийся номер - новый ключ запроса.
 * Пока идёт новый, на экране прежний ответ.
 */

/** Задания проекта и их прогоны, новые первыми. */
export const useJobs = (agentId: string, projectKey: string) => {
  const client = useClient()
  const desk = useDesk(agentId)

  return useQuery({
    queryKey: queryKeys.jobs(agentId, projectKey, desk?.tasks ?? -1),
    queryFn: desk
      ? async (): Promise<TasksWire> =>
          await commandData(client, agentId, 'tasks.list', { projectKey })
      : skipToken,
    placeholderData: keepPreviousData,
  })
}

/** Прогон целиком: отчёт, сон поручения, его вопросы. */
export const useJobRun = (agentId: string, runId: string) => {
  const client = useClient()
  const desk = useDesk(agentId)

  return useQuery({
    queryKey: queryKeys.jobRun(agentId, runId, desk?.tasks ?? -1),
    queryFn: desk
      ? async (): Promise<TaskRunWire> => await commandData(client, agentId, 'tasks.run', { runId })
      : skipToken,
    placeholderData: keepPreviousData,
  })
}

/**
 * Журнал прогона страницами - как журнал шага сценария: конец, потом страницы выше. Живьём не
 * обновляется - «обновить» в шапке.
 */
export const useJobLog = (agentId: string, runId: string) => {
  const client = useClient()

  return useInfiniteQuery({
    queryKey: queryKeys.jobLog(agentId, runId),
    queryFn: async ({ pageParam }): Promise<StepLogWire> =>
      await commandData(client, agentId, 'tasks.log', {
        runId,
        ...(pageParam !== undefined && { before: pageParam }),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: () => undefined,
    getPreviousPageParam: (first) => (first.hasEarlier ? first.items[0]?.id : undefined),
    staleTime: Infinity,
  })
}
