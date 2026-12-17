import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info'

/**
 * marker - точка тона и тихий текст, для строк и таблиц; status - точка и текст цветом тона,
 * состояние, которое надо заметить в плотной строке рядом с тихим текстом (прогон сценария на
 * карточке); soft - мягкая плашка: заливка тона, обычный регистр, без рамки.
 */
export type BadgeVariant = 'marker' | 'status' | 'soft'

/**
 * xs - обычная метка: кегль xs, значок xs. sm - метка в строке текста sm рядом с другой
 * подписью (состояние прогона в подвале карточки): той же величины, что сосед, иначе подписи
 * встают на разные линии.
 */
export type BadgeSize = 'xs' | 'sm'

export type BadgeProps = {
  tone?: BadgeTone | undefined
  variant?: BadgeVariant | undefined
  size?: BadgeSize | undefined
  /**
   * Значок перед текстом: о чём метка (срок, приоритет, сценарий). У marker и status он встаёт
   * на место точки и берёт её цвет тона - точка рядом со значком ничего не добавляла бы.
   */
  icon?: LucideIcon | undefined
  /** Подпись значка для скринридера, когда он говорит своё (будильник - «запуск в срок»). */
  iconLabel?: string | undefined
  /**
   * То, о чём метка, ещё пишется или идёт: метка дышит (миксин breathing). Мысль, которую модель
   * пишет, вызов, который она ещё не дописала (ADR 0226): живое в ленте - дыханием, а не словом.
   */
  live?: boolean | undefined
  /** Короткое слово или число: «Active», «3», «ahead 2». */
  children: ReactNode
}
