import type { ReactNode } from 'react'
import { useRef, useState, useLayoutEffect } from 'react'

/**
 * Свёрнутый длинный текст (Fold, пояснение Toast). Обрезан ли он и на какой высоте (cut), видно
 * только у свёрнутого: у раскрытого нет потолка строк, и пока он раскрыт, ответ держится прежним.
 * Мерит ResizeObserver: его первый ответ приходит после раскладки, до отрисовки, так что кнопка
 * встаёт в том же кадре. Наблюдение заводится заново на каждый новый текст: у обрезанного блока
 * высота не меняется, когда текста становится ещё больше; ширину и размер текста он ловит сам - по
 * блоку и по его содержимому, у которого потолка нет. Как мерить (measure, Fold.utils), решает
 * способ обрезки.
 */
export const useFold = (
  content: ReactNode,
  isEnabled: boolean,
  measure: (node: HTMLElement) => number | null,
) => {
  const textRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [cut, setCut] = useState<number | null>(null)
  const canFold = isEnabled && Boolean(content) && cut !== null
  // Текст пропал или сворачивать его больше не просят - и раскрытого больше нет.
  const isExpanded = isOpen && canFold

  useLayoutEffect(() => {
    const node = textRef.current

    if (!node || !isEnabled || isExpanded) return

    const observer = new ResizeObserver(() => setCut(measure(node)))

    observer.observe(node)
    for (const child of node.children) observer.observe(child)

    return () => observer.disconnect()
  }, [content, isEnabled, isExpanded, measure])

  const toggle = () => {
    // Свёрнутое показывает первые строки: прокрутка раскрытого иначе осталась бы в обрезанном
    // блоке, и над обрезом стояла бы середина текста.
    if (isExpanded && textRef.current) textRef.current.scrollTop = 0

    setIsOpen(!isExpanded)
  }

  return { textRef, isExpanded, canFold, cut, toggle }
}
