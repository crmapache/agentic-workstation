import type { RouteOf } from '../../lib/route.types'
import { useInventory } from '../../state/remote.queries'

/** Экран разговора по его id: проект знает список машины. Разговора в нём нет (прогон) - null. */
export const useConversationRoute = (
  agentId: string,
  conversationId: string | null,
): RouteOf<'conversation'> | null => {
  const projects = useInventory(agentId).data?.projects ?? []
  const project = projects.find((one) =>
    one.conversations.some((conversation) => conversation.id === conversationId),
  )

  return project && conversationId
    ? { name: 'conversation', agentId, projectKey: project.key, conversationId }
    : null
}
