import type { RefObject } from 'react'
import { useEffect } from 'react'

/** Метка чипа, задетого выделением: рисуется тем же кольцом, что чип, на котором встала стрелка. */
const PICKED_ATTRIBUTE = 'data-picked'

/** Где искать задетые чипы: общий предок выделения внутри scope или весь scope, если оно шире. */
const searchArea = (scope: HTMLElement, range: Range): Element | null => {
  const common = range.commonAncestorContainer

  if (scope.contains(common)) return common instanceof Element ? common : common.parentElement

  return common.contains(scope) ? scope : null
}

/**
 * Чипы, которые задело выделение (мышью, Shift со стрелками, нажатием по чипу), - меткой
 * data-picked: узел чипа в поле неделим, и браузер его не красит, а в ленте краска выделения
 * ложилась на подпись внутри плашки, и плашка не выглядела выбранной. selector - узлы чипов внутри
 * scope; ищется только под общим предком выделения, лента с сотней чипов не перебирается целиком.
 */
export const usePickedChips = (scope: RefObject<HTMLElement | null>, selector: string) => {
  useEffect(() => {
    const marked = new Set<Element>()

    const mark = () => {
      const root = scope.current
      const selection = window.getSelection()
      const range =
        selection && selection.rangeCount > 0 && !selection.isCollapsed
          ? selection.getRangeAt(0)
          : null
      const area = root && range ? searchArea(root, range) : null
      const next = new Set<Element>()

      area?.querySelectorAll(selector).forEach((chip) => {
        if (range?.intersectsNode(chip)) next.add(chip)
      })

      for (const chip of marked) if (!next.has(chip)) chip.removeAttribute(PICKED_ATTRIBUTE)
      for (const chip of next) if (!marked.has(chip)) chip.setAttribute(PICKED_ATTRIBUTE, '')

      marked.clear()
      next.forEach((chip) => marked.add(chip))
    }

    document.addEventListener('selectionchange', mark)

    return () => {
      document.removeEventListener('selectionchange', mark)

      for (const chip of marked) chip.removeAttribute(PICKED_ATTRIBUTE)
    }
  }, [scope, selector])
}
