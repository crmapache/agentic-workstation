import { useRef, useState, useEffect, useCallback } from 'react'

import { COPIED_FEEDBACK_MS } from './clipboard.constants'

/**
 * Копирование в буфер с отметкой «скопировано» на пару секунд: кнопка меняет иконку,
 * чтобы было видно, что нажатие сработало. Текст пишется сам; запись с несколькими видами
 * (текст и html кусков, copyTokens) приходит готовым обещанием. Обещание с false - буфер
 * не тронут (секрет хранилища копирует главный процесс и может отказать): отметки нет.
 */
export const useCopy = () => {
  const [isCopied, setIsCopied] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  const copy = useCallback((what: string | Promise<void | boolean>) => {
    void (typeof what === 'string' ? navigator.clipboard.writeText(what) : what).then((done) => {
      if (done === false) return

      setIsCopied(true)

      if (timer.current !== null) window.clearTimeout(timer.current)

      timer.current = window.setTimeout(() => setIsCopied(false), COPIED_FEEDBACK_MS)
    })
  }, [])

  return { isCopied, copy }
}
