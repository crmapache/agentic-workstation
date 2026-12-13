import type { ReactNode } from 'react'

/**
 * Тон подписи: neutral - о чём просто сообщают (сжатие контекста, звонок); accent - что IDE
 * сделает сама (продолжит после лимита); warning - на что стоит взглянуть (фон погиб с процессом,
 * лимит); danger - поломка (процесс упал).
 */
export type NoteLineTone = 'neutral' | 'accent' | 'warning' | 'danger'

export type NoteLineProps = {
  /** Первое слово строки обычным регистром: Context, Background, Voice. */
  label: string
  tone?: NoteLineTone | undefined
  /** Идёт сейчас (сжатие, повтор): подпись «дышит». */
  pending?: boolean | undefined
  /** Справа, на базовой линии первой строки: время, длительность, отсчёт - тихим моно. */
  meta?: string | undefined
  /** Справа, после meta: действие строки (кнопка sm). */
  action?: ReactNode
  children: ReactNode
}
