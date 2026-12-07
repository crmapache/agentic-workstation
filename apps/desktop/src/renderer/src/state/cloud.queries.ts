import type { CloudState } from '@shared/tracker'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { QUERY_KEYS } from './query-keys'

/**
 * Облако IDE (ADR 0102): один аккаунт на доски трекера и хранилище секретов (ADR 0168). Его
 * значок стоит в шапках обоих видов, окно аккаунта - одно.
 */
export const useCloudState = () =>
  useQuery({
    queryKey: QUERY_KEYS.cloudState,
    queryFn: () => invoke('cloud:state'),
    staleTime: Infinity,
  })

/** Подписка облака, одна на окно: состояние - в кэш. */
export const useCloudSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('cloud:changed', (state) => {
    queryClient.setQueryData<CloudState>(QUERY_KEYS.cloudState, state)
  })
}
