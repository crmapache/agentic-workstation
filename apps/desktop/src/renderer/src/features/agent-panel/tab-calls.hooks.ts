import { useRef, useState, useEffect } from 'react'

import type { AgentPanelState } from '@shared/conversation'
import { useQueryClient } from '@tanstack/react-query'

import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'
import { currentCallView } from './call-view'
import { isWatched } from './sounds.utils'
import { useTabCallsStore } from './tab-calls.store'
import { isAskingCall, settledCalls } from './tab-calls.utils'
import { callTone } from './ConversationTabs/ConversationTabs.utils'

/**
 * Свет вкладки, которая позвала (событие agent:call): фоновая светится цветом повода,
 * пока её не откроют или разговор не пойдёт дальше (новый ход, снятый вопрос); открытая -
 * только если позвала, пока на неё не смотрели (окно не впереди, панель закрыта), и гаснет
 * от первого действия в панели. Звук решает так же (sounds.hooks.ts). Закрытые вкладки свет
 * уносят с собой. Подписка одна на окно.
 */
export const useTabCallsSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('agent:call', ({ provider: owner, call }) => {
    const { addCall, answerCalls } = useTabCallsStore.getState()

    // Смотрит прямо на вкладку - новый зов не светит, а прежний свет той же вкладки уже увиден.
    if (isWatched(call, currentCallView(queryClient, owner))) {
      answerCalls([call.conversationId])

      return
    }

    const conversation = queryClient
      .getQueryData<AgentPanelState>(QUERY_KEYS.agentState(owner))
      ?.conversations.find((item) => item.id === call.conversationId)

    addCall(call.conversationId, {
      reason: call.reason,
      tone: callTone(call.reason),
      at: call.at,
      provider: owner,
      asking: isAskingCall(call.reason, conversation),
    })
  })

  // Новое состояние панели гасит свет её вкладок, которые закрыли или чей разговор пошёл
  // дальше без человека в панели: аккаунт сменили, лимит переждали, ответили с телефона. У
  // другой панели свои разговоры, и её свет это состояние не трогает.
  useIpcEvent('agent:state', ({ provider, state }) => {
    const { calls, answerCalls } = useTabCallsStore.getState()

    answerCalls(settledCalls(calls, provider, state.conversations))
  })
}

/**
 * Открыли вкладку - её свет гаснет. Открытие - это смена выбранной вкладки, а не «на
 * экране»: выбранная, позвавшая, пока окно было не впереди, светится дальше, пока в
 * панели что-то не сделают (AgentPanelView).
 */
export const useAnswerOnOpen = (activeId: string | null) => {
  const answerCalls = useTabCallsStore((store) => store.answerCalls)
  const shown = useRef(activeId)

  useEffect(() => {
    if (shown.current === activeId) return

    shown.current = activeId

    if (activeId) answerCalls([activeId])
  }, [activeId, answerCalls])
}

/**
 * Пора ли свету замереть: 30 секунд в окне ни мыши, ни клавиш. Будит движение, клавиша
 * и новый зов (stir) - на полосу смотрят по звуку, с мышью в редакторе. Цвет остаётся
 * всегда: «какая это была» отвечает он, движение только зовёт взгляд.
 */
export const useResting = (restAfterMs: number, stir: number, enabled: boolean): boolean => {
  const [resting, setResting] = useState(false)
  const stirredAt = useRef(0)

  useEffect(() => {
    if (!enabled) return

    let timer = 0
    const check = () => {
      const left = stirredAt.current + restAfterMs - Date.now()

      if (left > 0) timer = window.setTimeout(check, left)
      else setResting(true)
    }
    const wake = () => {
      stirredAt.current = Date.now()
      setResting(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(check, restAfterMs)
    }

    wake()
    window.addEventListener('pointermove', wake, { passive: true })
    window.addEventListener('keydown', wake)

    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [enabled, restAfterMs, stir])

  return enabled && resting
}
