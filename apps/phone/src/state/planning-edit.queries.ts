import { useQuery, skipToken, keepPreviousData } from '@tanstack/react-query'

import type { CalendarSourcesWire } from '@agentic-workstation/remote-protocol/planning-edit-wire-types'

import { useClient } from '../lib/client'
import { commandData } from './command-data'
import { useDesk } from './desk.queries'
import { usePlanningRevisions } from './planning.queries'
import { queryKeys } from './query-keys'

/**
 * Источники календаря с полями формы и из чего выбирать (ADR 0259) - командой, пока экран открыт:
 * новый номер календаря (синк, правка) - новый ключ, экран перечитывает сам. IDE без стола
 * (useDesk null) их не даёт - запроса нет.
 */
export const useCalendarSources = (agentId: string) => {
  const client = useClient()
  const revisions = usePlanningRevisions(agentId)
  const desk = useDesk(agentId)

  return useQuery({
    queryKey: queryKeys.calendarSources(agentId, revisions?.calendar ?? -1),
    queryFn:
      revisions && desk
        ? async (): Promise<CalendarSourcesWire> =>
            await commandData(client, agentId, 'calendar.sources', {})
        : skipToken,
    placeholderData: keepPreviousData,
  })
}
