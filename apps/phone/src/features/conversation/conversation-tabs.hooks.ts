import type { ProviderCaps } from '@agentic-workstation/remote-protocol/wire-types'

import type { RouteOf } from '../../lib/route.types'
import { navigateFromHere } from '../../lib/router.store'
import { parentOf } from '../../lib/routes'
import { useCommand } from '../../state/commands.hooks'
import { useDesk } from '../../state/desk.queries'

/**
 * Вкладка разговора с телефона (ADR 0259): закрепить, форкнуть, закрыть - как в полосе вкладок окна.
 * Команды живут на экране, а не в листе настроек: закрытая вкладка уходит из IDE раньше итога, и
 * лист к нему уже снят. Форк - сразу в новую вкладку; закрытая - назад к проекту. IDE постарше этих
 * команд не знает (нет desk) - кнопок нет; форка нет и у провайдера, который его не объявил.
 */
export const useTabActions = (
  route: RouteOf<'conversation'>,
  provider: ProviderCaps | undefined,
) => {
  const { agentId, projectKey, conversationId } = route
  const available = useDesk(agentId) !== null
  const fork = useCommand(agentId, 'conversation.fork')
  const close = useCommand(agentId, 'conversation.close')
  const pin = useCommand(agentId, 'conversation.pin')

  const handleFork = async (beforeMessageId: string | null) => {
    const navigate = navigateFromHere()
    const opened = await fork.mutateAsync({ conversationId, beforeMessageId }).catch(() => null)

    if (opened)
      navigate({ name: 'conversation', agentId, projectKey, conversationId: opened.conversationId })
  }

  const handleClose = async () => {
    const navigate = navigateFromHere()
    const closed = await close
      .mutateAsync({ conversationId })
      .then(() => true)
      .catch(() => false)

    if (closed) navigate(parentOf(route), { replace: true })
  }

  return {
    available,
    canFork: available && provider?.fork === true,
    canForkAtMessage: available && provider?.forkAtMessage === true,
    busy: fork.isPending || close.isPending || pin.isPending,
    handleFork: (beforeMessageId: string | null) => void handleFork(beforeMessageId),
    handleClose: () => void handleClose(),
    handlePin: (pinned: boolean) => pin.mutate({ conversationId, pinned }),
  }
}
