import { useQuery } from '@tanstack/react-query'

import type { FleetTranscriptWire } from '@agentic-workstation/remote-protocol/conversation-wire-types'

import { useClient } from '../../../lib/client'
import { useNow } from '../../../lib/now.hooks'
import { commandData } from '../../../state/command-data'
import { queryKeys } from '../../../state/query-keys'
import { useInventory } from '../../../state/remote.queries'
import type { FleetReader, FleetAgentView } from './AgentRun.types'

/**
 * Разговор агента флота с диска IDE (conversation.readFleetAgent) - как окно агента в панели:
 * запись важнее превью из отчёта, отчёт режет задание и ответ до 400 знаков. Перечитывается, когда
 * агент сменил состояние: у кончившего появился ответ. CLI не назвал запись - читать нечего.
 */
export const useFleetTranscript = (reader: FleetReader, agent: FleetAgentView) => {
  const client = useClient()

  return useQuery({
    queryKey: queryKeys.fleetAgent(
      reader.agentId,
      reader.conversationId,
      agent.agentId,
      agent.state,
    ),
    queryFn: async (): Promise<FleetTranscriptWire> =>
      await commandData(client, reader.agentId, 'conversation.readFleetAgent', {
        conversationId: reader.conversationId,
        fleetAgentId: agent.agentId,
      }),
    enabled: agent.agentId.length > 0,
    staleTime: Infinity,
  })
}

/**
 * Сейчас по часам IDE: время агентов флота - её отметки, а часы телефона могут отставать. Чья IDE
 * неизвестна (журнал шага) - по часам телефона: идущих агентов там нет.
 */
export const useIdeNow = (agentId: string | undefined, intervalMs: number): number => {
  const inventory = useInventory(agentId ?? '').data
  const now = useNow(intervalMs)

  return inventory ? now + inventory.at - inventory.receivedAt : now
}
