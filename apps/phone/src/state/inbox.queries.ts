import { useQuery, skipToken, keepPreviousData } from '@tanstack/react-query'

import type {
  InboxListWire,
  InboxSummaryWire,
} from '@agentic-workstation/remote-protocol/inbox-wire-types'

import { useClient } from '../lib/client'
import { commandData } from './command-data'
import { queryKeys } from './query-keys'
import { useInventory } from './remote.queries'

/**
 * Уведомления IDE (ADR 0245) - командой, когда экран открыт, как календарь и трекер: в инвентаре
 * только номер версии ленты и число ждущих, сменившийся номер - новый ключ запроса. Номер живёт,
 * пока жива IDE, поэтому в ключе и жизнь линии (epoch): перезапущенная IDE считает заново, и тот же
 * номер не должен показать ленту прошлой жизни. Пока идёт новый, на экране прежний ответ.
 */

/** Номер версии ленты и сколько ждёт; null - IDE старше и ленты телефону не даёт. */
export const useInboxSummary = (agentId: string | null): InboxSummaryWire | null =>
  useInventory(agentId ?? '').data?.inbox ?? null

/** Лента уведомлений машины: открытые новые первыми, за ними недавно закрытые. */
export const useInbox = (agentId: string) => {
  const client = useClient()
  const inventory = useInventory(agentId).data
  const summary = inventory?.inbox ?? null

  return useQuery({
    queryKey: queryKeys.inbox(agentId, inventory?.epoch ?? '', summary?.revision ?? -1),
    queryFn: summary
      ? async (): Promise<InboxListWire> => await commandData(client, agentId, 'inbox.list', {})
      : skipToken,
    placeholderData: keepPreviousData,
  })
}
