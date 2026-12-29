import type { ReactNode } from 'react'

export type FoldLines = 3 | 6 | 12

export type FoldProps = {
  /** Подпись кнопки у свёрнутого («Show more»). */
  showLabel: string
  /** Подпись кнопки у раскрытого («Show less»). */
  hideLabel: string
  /** sm - окно IDE: шесть строк; touch - телефон: кнопка под палец и три строки, экран короче. */
  size?: 'sm' | 'touch'
  /**
   * Сколько строк видно у свёрнутого вместо привычных размеру: больше - тексту, который человек
   * должен прочесть, прежде чем ответить (вызов, который он разрешает).
   */
  lines?: FoldLines
  /** Текст с любой разметкой внутри: абзацы, списки, код. */
  children: ReactNode
}
