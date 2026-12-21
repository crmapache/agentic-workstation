import type { DeskWire } from '@agentic-workstation/remote-protocol/desk-wire-types'

import { useInventory } from './remote.queries'

/**
 * Стол IDE в списке машины (ADR 0259): номера перемен заданий и хранилища, капсула Computer Use.
 * null - IDE старше: заданий, хранилища, git и правки трекера и календаря она телефону не даёт,
 * и их кнопок нет.
 */
export const useDesk = (agentId: string | null): DeskWire | null =>
  useInventory(agentId ?? '').data?.desk ?? null
