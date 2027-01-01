import { holdsProjectHarness } from '@shared/project-harness'
import type { ProviderId, ProviderInfo } from '@shared/providers'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { useProviders } from './providers.queries'
import { QUERY_KEYS } from './query-keys'
import { useActiveProject } from './workspace.queries'

/**
 * Работает ли открытый проект только со своим харнесом (ADR 0319). Владелец настройки - главный
 * процесс; меняют её в виде Harness, а знать о ней надо панелям провайдеров и выбору провайдера.
 */
export const useIsProjectOnly = (): boolean => {
  const projectPath = useActiveProject()?.rootPath ?? null
  const { data } = useQuery({
    queryKey: QUERY_KEYS.projectOnly(projectPath),
    queryFn: () =>
      projectPath === null ? false : invoke('harness:isProjectOnly', { projectPath }),
  })

  return data ?? false
}

/** Настройку поменяли: спросить о своих проектах заново. Подключается один раз, в корне окна. */
export const useProjectOnlySync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('harness:projectOnlyChanged', () => {
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.projectOnlyAll })
  })
}

/** Выключен ли провайдер в открытом проекте: без личного слоя он не умеет. */
export const useIsProviderOff = (provider: ProviderId): boolean => {
  const isProjectOnly = useIsProjectOnly()

  return isProjectOnly && !holdsProjectHarness(provider)
}

/** Провайдеры для работы в открытом проекте: кто в нём выключен - с пометкой для выбора. */
export const useProjectProviders = (): ProviderInfo[] => {
  const { data = [] } = useProviders()
  const isProjectOnly = useIsProjectOnly()

  return isProjectOnly
    ? data.map((one) => (holdsProjectHarness(one.id) ? one : { ...one, offInProject: true }))
    : data
}
