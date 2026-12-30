import { useRef, useEffect } from 'react'
import type { RefObject } from 'react'

import { isOwnFocus } from './CanvasFrame.utils'

/**
 * Пока человек печатает в чате, холст фокуса не получает (ADR 0315): скрипт прототипа, взявший его сам, отобрал
 * бы клавиатуру посреди слова. Такой фокус возвращается туда, где был. isInside - человек сейчас в холсте.
 */
export const useCanvasFocus = (frame: RefObject<HTMLIFrameElement | null>) => {
  const isInside = useRef(false)

  useEffect(() => {
    let key = { at: -Infinity, name: '' }
    let hasMoved = false
    let last: Element | null = document.activeElement

    const handleKey = (event: KeyboardEvent) => {
      key = { at: performance.now(), name: event.key }
      hasMoved = false
    }
    const handleMove = () => {
      hasMoved = true
    }
    const handleFocus = (event: FocusEvent) => {
      if (event.target === frame.current || !(event.target instanceof Element)) return
      last = event.target
      isInside.current = false
    }
    // Фокус ушёл из страницы - в холст или в другую программу: где он, уже видно.
    const handleBlur = () => {
      const node = frame.current
      if (!node || document.activeElement !== node || isInside.current) return
      const sinceKey = performance.now() - key.at
      isInside.current = isOwnFocus({ hasMoved, sinceKey, lastKey: key.name })
      if (isInside.current) return
      // Вернуть фокус можно, только когда браузер закончит его переводить.
      setTimeout(() => {
        if (last instanceof HTMLElement && last.isConnected) last.focus()
        else node.blur()
      })
    }

    window.addEventListener('keydown', handleKey, true)
    window.addEventListener('pointermove', handleMove, true)
    window.addEventListener('focusin', handleFocus)
    window.addEventListener('blur', handleBlur)

    return () => {
      window.removeEventListener('keydown', handleKey, true)
      window.removeEventListener('pointermove', handleMove, true)
      window.removeEventListener('focusin', handleFocus)
      window.removeEventListener('blur', handleBlur)
    }
  }, [frame])

  return isInside
}
