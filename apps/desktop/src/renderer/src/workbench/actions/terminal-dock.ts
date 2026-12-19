import { useEffect, useEffectEvent } from 'react'

import { useLayoutStore } from '../../state/layout.store'
import type { RunInTerminal } from '../../state/terminal-run.context'
import { useActiveProject } from '../../state/workspace.queries'
import { useTerminalActions } from '../../features/terminal/terminal.queries'
import { useTerminalStore } from '../../features/terminal/terminal.store'

/** Узел терминала - его ставит TerminalPanel. */
const TERMINAL_PANEL = '[data-terminal-panel]'

const isTerminalKey = (event: KeyboardEvent) =>
  event.key === 'F12' && event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey

/**
 * Терминал под панелью провайдера (ADR 0037), как Terminal в WebStorm. Кнопка полосы -
 * показать с клавиатурой в оболочке или спрятать. Клавиша и поиск везде: спрятан или фокус
 * не в нём - показать и поставить клавиатуру в оболочку; уже в нём - спрятать.
 */
export const useTerminalToggle = () => {
  const setTerminalOpen = useLayoutStore((state) => state.setTerminalOpen)
  const requestFocus = useTerminalStore((store) => store.requestFocus)

  const show = () => {
    setTerminalOpen(true)
    requestFocus()
  }

  return {
    /** Кнопка полосы: открытый прячет, закрытый показывает. */
    toggle: () => (useLayoutStore.getState().terminal.isOpen ? setTerminalOpen(false) : show()),
    /** Клавиша и поиск везде: прячет, только если человек уже в терминале. */
    toggleFromKeyboard: () => {
      const isInside = document.activeElement?.closest(TERMINAL_PANEL) !== null

      if (useLayoutStore.getState().terminal.isOpen && isInside) return setTerminalOpen(false)

      show()
    },
  }
}

/**
 * ⌥F12 на всё окно, как в WebStorm: в фазе перехвата, иначе нажатие съела бы оболочка в
 * терминале. Поверх модального диалога молчит.
 */
export const useTerminalKey = (onToggle: () => void) => {
  const handleToggle = useEffectEvent(onToggle)

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (!isTerminalKey(event) || event.repeat || document.querySelector('dialog:modal')) return

      event.preventDefault()
      event.stopImmediatePropagation()
      handleToggle()
    }

    window.addEventListener('keydown', handleKey, true)

    return () => window.removeEventListener('keydown', handleKey, true)
  }, [])
}

/**
 * Команда в новой вкладке терминала активного проекта (ADR 0251): вкладка выбрана, терминал
 * открыт, клавиатура в нём - человек видит вывод и отвечает сам. Оболочка не поднялась - ничего.
 */
export const useRunInTerminal = (): RunInTerminal => {
  const projectId = useActiveProject()?.id
  const { open, type } = useTerminalActions()
  const pick = useTerminalStore((store) => store.pick)
  const requestFocus = useTerminalStore((store) => store.requestFocus)
  const setTerminalOpen = useLayoutStore((state) => state.setTerminalOpen)

  return async (command) => {
    const sessionId = projectId ? await open(projectId) : null

    if (!projectId || !sessionId) return

    pick(projectId, sessionId)
    setTerminalOpen(true)
    requestFocus()
    await type(sessionId, `${command}\r`)
  }
}
