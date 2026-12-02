import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import type { AgentPanelState } from '@shared/conversation'
import type { Project } from '@shared/workspace'
import { useQueryClient } from '@tanstack/react-query'

import { useIpcEvent } from '../../lib/ipc.hooks'
import { useActionNoticeStore } from '../../state/action-notice.store'
import { usePanelProvider } from '../../state/panel-provider.context'
import { QUERY_KEYS } from '../../state/query-keys'
import { leavesProjectEmpty } from './chat-delete.utils'
import { useComposerStore } from './composer.store'
import { useConversationActions } from './conversation-actions.hooks'
import { usePanelStore } from './panel.store'
import type { ChatDeletion } from './panel.types'
import { usePinsStore } from './pins.store'
import { useTabCallsStore } from './tab-calls.store'

/**
 * Разговоры удалены насовсем (событие agent:deleted, ADR 0155) - из окна или с телефона: окно
 * забывает их черновики и историю поля, закреплённое, свет вкладки и ленту в кэше. Подписка
 * одна на окно.
 */
export const useDeletedChatsSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('agent:deleted', ({ provider, conversationIds }) => {
    useComposerStore.getState().forget(conversationIds)
    usePinsStore.getState().forget(conversationIds)
    useTabCallsStore.getState().answerCalls(conversationIds)

    for (const id of conversationIds) {
      queryClient.removeQueries({ queryKey: QUERY_KEYS.agentFeed(provider, id) })
    }
  })
}

/**
 * Удалить после «точно?» в диалоге (ADR 0155): разговор вкладки, прошлый разговор истории или
 * закрытую вкладку. Уходит последняя вкладка проекта - экран «Let's start», как после закрытия.
 * История перечитывается. Итог - в углу окна: удалено, что-то осталось на диске (тогда разговор
 * виден в истории, оттуда его удаляют снова) или удаление не дошло до главного процесса.
 */
export const useDeleteChat = () => {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const provider = usePanelProvider()
  const { deleteConversation, deleteHistory, deleteClosed } = useConversationActions()
  const setEmptied = usePanelStore((store) => store.setEmptied)

  return useCallback(
    async (project: Project, target: ChatDeletion) => {
      const state = queryClient.getQueryData<AgentPanelState>(QUERY_KEYS.agentState(provider))

      if (leavesProjectEmpty(state?.conversations ?? [], project.rootPath, target)) {
        setEmptied(project.rootPath, true)
      }

      const complete =
        target.kind === 'tab'
          ? await deleteConversation(target.conversationId)
          : target.kind === 'history'
            ? await deleteHistory(project.id, target.sessionId)
            : await deleteClosed(project.id, target.closedId)
      const { show } = useActionNoticeStore.getState()

      void queryClient.invalidateQueries({
        queryKey: QUERY_KEYS.agentHistory(provider, project.id),
      })

      if (complete === true) {
        show({ tone: 'success', title: t('agentPanel.deleteChat.done') })
      } else if (complete === false) {
        show({
          tone: 'danger',
          title: t('agentPanel.deleteChat.leftovers'),
          details: t('agentPanel.deleteChat.leftoversDetails'),
        })
      } else {
        show({ tone: 'danger', title: t('agentPanel.deleteChat.failed') })
      }
    },
    [t, queryClient, provider, deleteConversation, deleteHistory, deleteClosed, setEmptied],
  )
}
