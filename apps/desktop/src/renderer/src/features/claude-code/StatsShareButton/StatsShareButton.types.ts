import type { RefObject } from 'react'

/** Что кнопка сейчас делает: рисует, нарисовала (нажатие покажет файл), не вышло. */
export type ShareState = 'idle' | 'drawing' | 'done' | 'failed'

export type StatsShareButtonProps = {
  /** Что рисовать: весь экран или одну карточку. */
  target: RefObject<HTMLElement | null>
  /** Имя файла без расширения: «claude-code-statistics-2026-10-19». */
  name: string
  /** Подпись и подсказка в покое. */
  label: string
  /** Одна ачивка: своя ширина и шапка «Look what I got» сверху. */
  card?: boolean
}
