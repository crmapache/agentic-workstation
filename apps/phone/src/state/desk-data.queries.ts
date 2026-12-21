import { useQuery, skipToken, keepPreviousData } from '@tanstack/react-query'

import type {
  GitDiffWire,
  GitChangesWire,
} from '@agentic-workstation/remote-protocol/git-wire-types'
import type { VaultWire } from '@agentic-workstation/remote-protocol/vault-wire-types'

import { useClient } from '../lib/client'
import { commandData } from './command-data'
import { useDesk } from './desk.queries'
import { queryKeys } from './query-keys'

/**
 * Записи хранилища открытого проекта (ADR 0260) - командой, когда экран открыт. Номер перемены
 * хранилища в инвентаре - в ключе запроса: запись заполнили где угодно - экран перечитает сам.
 * Значений секретов в ответе нет вовсе: в кэш попадает только «заполнено».
 */
export const useVault = (agentId: string, projectKey: string) => {
  const client = useClient()
  const desk = useDesk(agentId)

  return useQuery({
    queryKey: queryKeys.vault(agentId, projectKey, desk?.vault ?? -1),
    queryFn: desk
      ? async (): Promise<VaultWire> =>
          await commandData(client, agentId, 'vault.list', { projectKey })
      : skipToken,
    placeholderData: keepPreviousData,
  })
}

/**
 * Изменения проекта (ADR 0261). Номера перемен у git нет: список перечитывается при каждом
 * открытии экрана и после коммита, а не держится свежим подпиской.
 */
export const useChanges = (agentId: string, projectKey: string) => {
  const client = useClient()
  const desk = useDesk(agentId)

  return useQuery({
    queryKey: queryKeys.changes(agentId, projectKey),
    queryFn: desk
      ? async (): Promise<GitChangesWire> =>
          await commandData(client, agentId, 'git.changes', { projectKey })
      : skipToken,
    refetchOnMount: 'always',
  })
}

/** Разница одного файла с последним коммитом - тоже свежая при каждом открытии. */
export const useDiff = (agentId: string, projectKey: string, path: string) => {
  const client = useClient()
  const desk = useDesk(agentId)

  return useQuery({
    queryKey: queryKeys.diff(agentId, projectKey, path),
    queryFn: desk
      ? async (): Promise<GitDiffWire> =>
          await commandData(client, agentId, 'git.diff', { projectKey, path })
      : skipToken,
    refetchOnMount: 'always',
  })
}
