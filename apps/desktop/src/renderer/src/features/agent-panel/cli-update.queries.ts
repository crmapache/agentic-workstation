import type { CliUpdate, CliUpdates } from '@shared/cli-updates'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { usePanelProvider } from '../../state/panel-provider.context'
import { QUERY_KEYS } from '../../state/query-keys'

/** Все обновления CLI разом - одна запись кэша на окно; панель берёт своего провайдера. */
const cliUpdatesQuery = {
  queryKey: QUERY_KEYS.cliUpdates,
  queryFn: () => invoke('cliUpdates:get'),
  staleTime: Infinity,
}

/**
 * Обновление CLI провайдера этой панели (ADR 0251); null - показывать нечего. Владелец - главный
 * процесс: он проверяет версии и ведёт установщик, окно держит зеркало.
 */
export const usePanelCliUpdate = (): CliUpdate | null => {
  const provider = usePanelProvider()

  return (
    useQuery({ ...cliUpdatesQuery, select: (updates) => updates[provider] ?? null }).data ?? null
  )
}

/** Ход установщика и новые версии - событием в тот же кэш. Подключается один раз, в корне окна. */
export const useCliUpdatesSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('cliUpdates:changed', (updates) => {
    queryClient.setQueryData(QUERY_KEYS.cliUpdates, updates)
  })
}

/** Обновить CLI панели и убрать плашку готового или сбоя; ответ - все обновления, в кэш. */
export const useCliUpdateActions = () => {
  const queryClient = useQueryClient()
  const provider = usePanelProvider()
  const keep = {
    onSuccess: (updates: CliUpdates) => queryClient.setQueryData(QUERY_KEYS.cliUpdates, updates),
  }
  const run = useMutation({ mutationFn: () => invoke('cliUpdates:run', { provider }), ...keep })
  const dismiss = useMutation({
    mutationFn: () => invoke('cliUpdates:dismiss', { provider }),
    ...keep,
  })

  return { run: () => run.mutate(), dismiss: () => dismiss.mutate() }
}
