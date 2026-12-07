import { use, useRef, useState, useEffect, useEffectEvent, useLayoutEffect } from 'react'
import type { KeyboardEvent } from 'react'

import type { Conversation } from '@shared/conversation'
import type { Project } from '@shared/workspace'
import { useQueryClient } from '@tanstack/react-query'

import { asideOpen, useAsideActions } from './aside.queries'
import { useComposerStore } from './composer.store'
import { useConversationActions } from './conversation-actions.hooks'
import { hasContent, EMPTY_DRAFT } from './draft.utils'
import { useModeAvailability } from './modes.hooks'
import type { PaneKeys, PaneKeyListener } from './pane-keys.context'
import { PaneKeysContext } from './pane-keys.context'
import { nextMode, strayDigit, cardCovered, fromOverlay } from './pane-keys.utils'
import { usePanelShown } from './panel-shown.hooks'
import { usePanelCapabilities } from './panel.queries'
import { usePanelStoreApi } from './panel.store'

/**
 * Клавиши панели разговора по порядку ACC: сначала карточки над полем (цифры, Enter),
 * потом Esc - Stop, только если идёт ход (подсказку поля Esc закрывает раньше, сам), и
 * Shift+Tab - следующий режим с пропуском недоступных. Пока метод ввода собирает
 * символ, клавиши его. Цифры карточек видная панель слышит и мимо себя (strayDigit): фокус
 * после ответа мышью уходит в никуда, и вторая карточка подряд цифр не слышала.
 */
export const usePaneKeys = (
  project: Project,
  conversation: Conversation | null,
  draftKey: string,
) => {
  const [listeners] = useState(() => new Set<PaneKeyListener>())
  const paneRef = useRef<HTMLDivElement>(null)
  const [keys] = useState<PaneKeys>(() => ({
    register: (listener) => {
      listeners.add(listener)

      return () => listeners.delete(listener)
    },
    focus: () => paneRef.current?.focus(),
  }))
  const { interrupt, setOptions } = useConversationActions()
  const queryClient = useQueryClient()
  const asides = useAsideActions()
  const available = useModeAvailability(project.id, conversation)
  const capabilities = usePanelCapabilities()
  const isShown = usePanelShown()
  const panelStore = usePanelStoreApi()
  const isRunning = conversation !== null && conversation.status !== 'idle'

  /** Отдать клавишу карточкам над полем; true - она их. */
  const toCards = (event: globalThis.KeyboardEvent): boolean => {
    const composerEmpty = !hasContent(useComposerStore.getState().drafts[draftKey] ?? EMPTY_DRAFT)

    return [...listeners].some((listener) => listener(event, composerEmpty))
  }
  const toCardsNow = useEffectEvent(toCards)

  // Слушатель окна - пузырём, после React: клавишу, которую взял кто-то другой, не трогаем.
  useEffect(() => {
    if (!isShown) return

    const handleStray = (event: globalThis.KeyboardEvent) => {
      const pane = paneRef.current

      if (!pane || event.defaultPrevented || event.isComposing) return
      if (!strayDigit(event, pane) || cardCovered(panelStore.getState().menu.open)) return

      toCardsNow(event)
    }

    window.addEventListener('keydown', handleStray)

    return () => window.removeEventListener('keydown', handleStray)
  }, [isShown, panelStore])

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const native = event.nativeEvent

    if (native.isComposing || toCards(native)) return

    if (event.key === 'Escape' && !event.defaultPrevented && !fromOverlay(event.target)) {
      // Карточку вопроса сбоку Esc закрывает раньше, чем останавливает ход: вопрос задали,
      // чтобы работу не останавливать (как в ACC).
      if (conversation && asideOpen(queryClient, conversation.id)) {
        event.preventDefault()

        return void asides.show(conversation.id, false)
      }

      if (!isRunning || !conversation) return

      event.preventDefault()
      void interrupt(conversation.id)
    } else if (event.key === 'Tab' && event.shiftKey && conversation) {
      event.preventDefault()
      void setOptions(conversation.id, {
        permissionMode: nextMode(conversation.permissionMode, available, capabilities.modes),
      })
    }
  }

  return { keys, paneRef, handleKeyDown }
}

/**
 * Слушать клавиши панели, пока компонент на экране (карточка разрешения или вопроса).
 * Последний слушатель в рендере - всегда актуальный, подписка одна.
 */
export const usePaneKey = (listener: PaneKeyListener, enabled = true) => {
  const keys = use(PaneKeysContext)
  const latest = useRef(listener)

  useLayoutEffect(() => {
    latest.current = listener
  })

  useEffect(() => {
    if (!keys || !enabled) return

    return keys.register((event, composerEmpty) => latest.current(event, composerEmpty))
  }, [keys, enabled])
}
