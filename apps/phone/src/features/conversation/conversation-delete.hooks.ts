import { useTranslation } from 'react-i18next'

import { CAP_DELETE } from '@agentic-workstation/remote-protocol/agent-messages'
import type { DeletedWire } from '@agentic-workstation/remote-protocol/command-results'

import type { RouteOf } from '../../lib/route.types'
import { navigateFromHere } from '../../lib/router.store'
import { parentOf } from '../../lib/routes'
import { useCommand } from '../../state/commands.hooks'
import { useInventory } from '../../state/remote.queries'
import { useToastStore } from '../../state/toast.store'

/** Итог удаления от IDE: complete false - что-то осталось на диске; ответа нет - не о чем говорить. */
const isComplete = (data: DeletedWire | null): boolean => data?.complete !== false

/**
 * Итог удаления разговора уведомлением (ADR 0155): удалён или удалён не весь - что-то осталось на
 * диске, и разговор виден в истории. Общий у экрана разговора и истории.
 */
export const useDeletedNotice = () => {
  const { t } = useTranslation()
  const show = useToastStore((state) => state.show)

  return (data: DeletedWire | null) => {
    if (isComplete(data)) {
      show(t('conversation.delete.done'), undefined, 'neutral')
    } else {
      show(t('conversation.delete.leftovers'), t('conversation.delete.leftoversText'), 'neutral')
    }
  }
}

/** Умеет ли IDE удалять разговоры (CAP_DELETE): старая кнопок удаления не получает. */
export const useCanDelete = (agentId: string): boolean =>
  useInventory(agentId).data?.caps.includes(CAP_DELETE) === true

/**
 * Удалить разговор насовсем (ADR 0155) - после «точно?» в настройках разговора. Команда живёт на
 * экране, а не в листе настроек: IDE шлёт «разговора нет» раньше итога, и лист к итогу уже снят.
 * Удалён - экран уходит к проекту (если человек ещё на нём), итог - уведомлением.
 */
export const useDeleteConversation = (route: RouteOf<'conversation'>) => {
  const canDelete = useCanDelete(route.agentId)
  // История проекта - чтение по просьбе, не зеркало: удалённый разговор из неё уходит сразу.
  const remove = useCommand(route.agentId, 'conversation.delete', {
    invalidates: ['history', route.agentId, route.projectKey],
  })
  const notice = useDeletedNotice()

  const handleDelete = async () => {
    const navigate = navigateFromHere()
    const data = await remove
      .mutateAsync({ conversationId: route.conversationId })
      .catch(() => null)

    // Отказ уже сказан уведомлением команды; разговор остался - уходить некуда.
    if (data === null) return

    notice(data)
    navigate(parentOf(route), { replace: true })
  }

  return {
    canDelete,
    isDeleting: remove.isPending,
    handleDelete: () => void handleDelete(),
  }
}
