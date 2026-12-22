import type { ReactNode } from 'react'

export type FoldProps = {
  /** Подпись кнопки у свёрнутого («Show more»). */
  showLabel: string
  /** Подпись кнопки у раскрытого («Show less»). */
  hideLabel: string
  /** sm - окно IDE: шесть строк; touch - телефон: кнопка под палец и три строки, экран короче. */
  size?: 'sm' | 'touch'
  /** Текст с любой разметкой внутри: абзацы, списки, код. */
  children: ReactNode
}
