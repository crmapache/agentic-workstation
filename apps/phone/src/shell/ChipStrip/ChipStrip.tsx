import type { ReactNode } from 'react'
import { useRef, useLayoutEffect } from 'react'

import styles from './ChipStrip.module.scss'

/**
 * Полоса плашек под шапкой экрана (ToggleChip): машины, проекты, потоки доски. Плашки в ряд,
 * лишние листаются вбок, полоса стоит на месте, когда листается тело. Выбранная плашка за краем
 * полосы выезжает на виду сама: иначе не видно, что выбрано (поток недели стоит третьим).
 */
export const ChipStrip = ({ label, children }: { label: string; children: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const strip = ref.current
    const pressed = strip?.querySelector<HTMLElement>('[aria-pressed="true"]')

    if (!strip || !pressed) return

    const left = pressed.offsetLeft - strip.offsetLeft
    const right = left + pressed.offsetWidth

    if (left < strip.scrollLeft || right > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = Math.max(0, left - (strip.clientWidth - pressed.offsetWidth) / 2)
    }
  })

  return (
    <div ref={ref} role="group" aria-label={label} className={styles.strip}>
      {children}
    </div>
  )
}
