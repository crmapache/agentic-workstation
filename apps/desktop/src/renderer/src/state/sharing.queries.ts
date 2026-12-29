import type { JoinFault, SharingView, ShareRequest } from '@shared/sharing'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { QUERY_KEYS } from './query-keys'

/** Общие аккаунты (ADR 0309). Владелец - главный процесс, здесь зеркало вида целиком. */
export const useSharing = () =>
  useQuery({
    queryKey: QUERY_KEYS.sharing,
    queryFn: () => invoke('sharing:get'),
    // Свои аккаунты меняются в панелях без события сюда: раздел открыли - список свежий.
    staleTime: 0,
  })

/** Гость вошёл, хозяин пропал, расход вырос - главный процесс шлёт вид сам. */
export const useSharingSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('sharing:state', (view) => queryClient.setQueryData(QUERY_KEYS.sharing, view))
}

/** Действия над ключами: каждый ответ - вид целиком, сразу в кэш. */
export const useSharingActions = () => {
  const queryClient = useQueryClient()
  const keep = (view: SharingView) => queryClient.setQueryData(QUERY_KEYS.sharing, view)

  return {
    /** Текст ключа есть только в этом ответе: в кэш он не кладётся. */
    share: async (request: ShareRequest): Promise<string> => {
      const { key, view } = await invoke('sharing:share', request)

      keep(view)

      return key
    },
    join: async (key: string): Promise<JoinFault | null> => {
      const { fault, view } = await invoke('sharing:join', { key })

      keep(view)

      return fault
    },
    pause: async (id: string, paused: boolean) =>
      keep(await invoke('sharing:pause', { id, paused })),
    revoke: async (id: string) => keep(await invoke('sharing:revoke', { id })),
    leave: async (id: string) => keep(await invoke('sharing:leave', { id })),
    retry: async (id: string) => keep(await invoke('sharing:retry', { id })),
  }
}
