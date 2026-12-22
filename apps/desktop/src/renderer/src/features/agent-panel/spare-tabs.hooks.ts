import { useRef, useEffect } from 'react'

import type { AgentPanelState } from '@shared/conversation'

import { useComposerStore } from './composer.store'
import { useConversationActions } from './conversation-actions.hooks'
import { sparesToDrop } from './spare-tabs.utils'

/**
 * Пустая вкладка, которую IDE открыла сама (запасная), уходит, как только в её проекте встаёт
 * настоящий разговор: агент открыл свой (`workstation`), человек вернул прошлый из истории или
 * завёл новый. Иначе «New chat» оставалась бы рядом, да ещё первой (просьба владельца). Во всех
 * проектах панели, а не только в видном: агент открывает разговоры и в фоновых. Вкладку, в поле
 * которой человек писал (и в прошлом запуске: черновик пришёл с диска), не трогает до конца
 * запуска, даже когда поле опустело: его очистил Send или человек стёр текст, чтобы написать
 * иначе. Решение - здесь: черновики живут в окне. Последнее слово - у главного процесса
 * (dropSpare): разговор во вкладке мог уже начаться.
 */
export const useDropSpareTabs = (state: AgentPanelState | undefined) => {
  const { dropSpare } = useConversationActions()
  const drafts = useComposerStore((store) => store.drafts)
  /** Вкладки, в поле которых в этом запуске стоял черновик. */
  const written = useRef(new Set<string>())
  // Убрать уже попросили: ответ ещё не пришёл, второй раз не просим.
  const asked = useRef(new Set<string>())

  useEffect(() => {
    for (const id of Object.keys(drafts)) written.current.add(id)

    if (!state) return

    for (const id of sparesToDrop(state.conversations, (key) => written.current.has(key))) {
      if (asked.current.has(id)) continue

      asked.current.add(id)
      void dropSpare(id)
    }
  }, [state, drafts, dropSpare])
}
