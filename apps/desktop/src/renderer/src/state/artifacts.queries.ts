import type { ArtifactAsk, ArtifactCard, ArtifactAccess } from '@shared/artifacts'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { useArtifactsStore } from './artifacts.store'
import { useLayoutStore } from './layout.store'
import { QUERY_KEYS } from './query-keys'

/** Артефакты IDE (ADR 0278): полка и страницы, которые ИИ пишет прямо сейчас. */
export const useArtifacts = () =>
  useQuery({
    queryKey: QUERY_KEYS.artifacts,
    queryFn: () => invoke('artifacts:state'),
    staleTime: Infinity,
  })

/** Один артефакт с полки; его нет (удалён или ещё не приехал) - null. */
export const useArtifact = (id: string): ArtifactCard | null => {
  const { data } = useArtifacts()

  return data?.items.find((item) => item.id === id) ?? null
}

/** Подписка артефактов, одна на окно: полка - в кэш, просьба открыть страницу - на вид. */
export const useArtifactsSync = () => {
  const queryClient = useQueryClient()
  const open = useOpenArtifact()

  useIpcEvent('artifacts:changed', (state) => {
    queryClient.setQueryData(QUERY_KEYS.artifacts, state)
  })
  useIpcEvent('artifacts:reveal', ({ id, comments }) => open(id, comments))
}

/** Показать страницу на виде Artifacts: из чата, уведомления, поиска. */
export const useOpenArtifact = () => {
  const showMainView = useLayoutStore((state) => state.showMainView)
  const open = useArtifactsStore((state) => state.open)

  return (id: string, withComments = false) => {
    open(id, withComments)
    showMainView('artifacts')
  }
}

/** Действия над артефактами: свежее состояние приходит событием, поэтому ответов они не несут. */
export const artifactActions = {
  write: (ask: ArtifactAsk) => invoke('artifacts:write', ask),
  retryWriting: (id: string) => invoke('artifacts:retryWriting', { id }),
  dropWriting: (id: string) => invoke('artifacts:dropWriting', { id }),
  setPalette: (id: string, palette: string) => invoke('artifacts:setPalette', { id, palette }),
  duplicate: (id: string) => invoke('artifacts:duplicate', { id }),
  remove: (ids: string[]) => invoke('artifacts:remove', { ids }),
  restore: (id: string, version: string) => invoke('artifacts:restore', { id, version }),
  /** Отпустить правку агента к гостям: по ссылке - то же, что здесь. */
  updateLink: (id: string) => invoke('artifacts:updateLink', { id }),
  share: (id: string, access: ArtifactAccess, guests: boolean) =>
    invoke('artifacts:share', { id, access, guests }),
}
