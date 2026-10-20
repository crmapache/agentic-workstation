import type { RemoteView } from '@shared/remote'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'

/** Удалённый доступ: связь с релеем, пара, устройства. Ведёт главный процесс (main/remote). */
export const useRemoteView = () =>
  useQuery({
    queryKey: QUERY_KEYS.remote,
    queryFn: () => invoke('remote:getState'),
    staleTime: Infinity,
  })

/** Сколько устройств сейчас смотрит проект - «◉ N» в ряду вкладок; 0 - никто. */
export const useRemoteWatchers = (projectPath: string): number => {
  const { data } = useRemoteView()

  return data?.watchers[projectPath] ?? 0
}

/** Держит кэш в синхроне с главным процессом. Подключается один раз, в корне окна. */
export const useRemoteSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('remote:state', (view) => {
    queryClient.setQueryData(QUERY_KEYS.remote, view)
  })
}

/** Действия экрана Remote access: ответ каждого - вид целиком, он и ложится в кэш. */
export const useRemoteActions = () => {
  const queryClient = useQueryClient()
  const put = (view: RemoteView) => queryClient.setQueryData(QUERY_KEYS.remote, view)
  const act = useMutation({ mutationFn: (run: () => Promise<RemoteView>) => run(), onSuccess: put })
  const relay = useMutation({
    mutationFn: (url: string) => invoke('remote:setRelay', { url }),
    onSuccess: ({ view }) => put(view),
  })

  return {
    setEnabled: (enabled: boolean) => act.mutate(() => invoke('remote:setEnabled', { enabled })),
    /** Адрес релея; false - не wss:// (кроме localhost), не принят. */
    setRelay: async (url: string) => (await relay.mutateAsync(url)).ok,
    startPairing: () => act.mutate(() => invoke('remote:startPairing')),
    cancelPairing: () => act.mutate(() => invoke('remote:cancelPairing')),
    approvePairing: () => act.mutate(() => invoke('remote:approvePairing')),
    revoke: (deviceId: string) => act.mutate(() => invoke('remote:revoke', { deviceId })),
  }
}
