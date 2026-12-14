import type { ReactNode } from 'react'

/** Есть что показать строкой: `cond && text` с ложью и пустая строка строки с зазором не дают. */
export const isShown = (node: ReactNode): boolean =>
  node !== undefined && node !== null && node !== false && node !== ''
