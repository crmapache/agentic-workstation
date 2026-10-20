import type { RefObject } from 'react'
import { useState, useEffect } from 'react'

/**
 * Ширина элемента, пока он на экране: панель такой ширины, какую сделал человек, - график
 * и календарь меряют себя, а не предполагают.
 */
export const useElementWidth = (ref: RefObject<HTMLElement | null>): number => {
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = ref.current

    if (!element) return

    const measure = () => setWidth(element.clientWidth)
    const observer = new ResizeObserver(measure)

    measure()
    observer.observe(element)

    return () => observer.disconnect()
  }, [ref])

  return width
}
