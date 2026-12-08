import { useCallback } from 'react'

import type { Conversation, AgentPanelState } from '@shared/conversation'
import { useQueryClient } from '@tanstack/react-query'

import { usePanelProvider } from '../../state/panel-provider.context'
import { QUERY_KEYS } from '../../state/query-keys'
import { useComposerStore } from './composer.store'
import { useConversationActions } from './conversation-actions.hooks'
import { usePanelStore } from './panel.store'
import { closeQuestion } from './tab-close.utils'

/**
 * Закрыть вкладку разговора без вопросов - уже решённое закрытие (ответ «Close» в
 * CloseTabDialog). Черновик остаётся в поле под id вкладки: вернувшаяся вкладка найдёт его там
 * же, а главный процесс узнаёт, что пустую вкладку с черновиком стоит помнить. Закрыли
 * последнюю вкладку проекта - экран «Let's start», а не новая пустая сама собой (как в ACC).
 */
export const useCloseTab = () => {
  const queryClient = useQueryClient()
  const provider = usePanelProvider()
  const { closeConversation } = useConversationActions()
  const setEmptied = usePanelStore((store) => store.setEmptied)

  return useCallback(
    (conversation: Conversation) => {
      const state = queryClient.getQueryData<AgentPanelState>(QUERY_KEYS.agentState(provider))
      const left = state?.conversations.filter(
        (item) => item.projectPath === conversation.projectPath && item.id !== conversation.id,
      )
      const hasDraft = Boolean(useComposerStore.getState().drafts[conversation.id])

      if (left?.length === 0) setEmptied(conversation.projectPath, true)

      return closeConversation(conversation.id, hasDraft)
    },
    [queryClient, closeConversation, setEmptied, provider],
  )
}

/**
 * Просьба закрыть вкладку - одна дорога для крестика, средней кнопки и ⌘W (byKey): закрывает
 * сразу или сначала спрашивает (closeQuestion). Черновик читается на миг нажатия: поле пишет
 * его в стор с каждой буквой.
 */
export const useRequestCloseTab = () => {
  const closeTab = useCloseTab()
  const setClosing = usePanelStore((store) => store.setClosing)

  return useCallback(
    (conversation: Conversation, byKey: boolean) => {
      const draft = useComposerStore.getState().drafts[conversation.id]
      const question = closeQuestion(conversation, draft, byKey)

      if (question) setClosing({ conversationId: conversation.id, question })
      else void closeTab(conversation)
    },
    [closeTab, setClosing],
  )
}
