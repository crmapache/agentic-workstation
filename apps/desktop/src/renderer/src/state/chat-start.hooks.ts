import type { ProviderId } from '@shared/providers'
import { useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { PROVIDER_VIEW_OF } from './layout.constants'
import { useLayoutStore } from './layout.store'
import { QUERY_KEYS } from './query-keys'
import { useActiveProject } from './workspace.queries'

/**
 * Отдать ИИ готовую работу новым чатом и сразу отправить (agent:startChat): кнопка, где человек
 * уже сказал «сделай», - «Install with Computer Use» в окне Browser Use. В отличие от передачи
 * чипом (useChatTargets) сообщение уходит само, а панель провайдера встаёт на экран с этим
 * разговором. Проекта нет или чат не завёлся - false.
 */
export const useChatStart = () => {
  const queryClient = useQueryClient()
  const project = useActiveProject()
  const showProviderView = useLayoutStore((state) => state.showProviderView)

  const start = async (provider: ProviderId, text: string): Promise<boolean> => {
    if (!project) return false

    try {
      const state = await invoke('agent:startChat', { provider, projectId: project.id, text })

      queryClient.setQueryData(QUERY_KEYS.agentState(provider), state)
      showProviderView(PROVIDER_VIEW_OF[provider])

      return true
    } catch {
      return false
    }
  }

  return { project, start }
}
