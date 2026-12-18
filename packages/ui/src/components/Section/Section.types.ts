import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

import type { BadgeTone } from '../Badge/Badge.types'

/**
 * lg - раздел вида: заголовок жирным и линия под шапкой раздела. md - группа внутри раздела
 * вида строкой: значок, заголовок обычным регистром, число (вид харнесса внутри уровня). sm -
 * раздел внутри окна или карточки: подпись капсом, без линии.
 */
export type SectionSize = 'lg' | 'md' | 'sm'

/**
 * Свёртка до шапки: раскрыт ли раздел и что сделать по нажатию. Свёрнутость хранит тот, кто
 * поставил раздел (обычно постоянный стор - помнится между вкладками и запусками).
 */
export type SectionCollapse = { expanded: boolean; onToggle: () => void }

export type SectionProps = {
  title: string
  /** Сколько в разделе рядом с заголовком: число или «12 of 25». */
  count?: number | string | undefined
  /**
   * Строка под заголовком - короткое состояние раздела («пока пусто»). Пояснение, что это
   * и как работает, - не сюда, а в help.
   */
  description?: string | undefined
  /** Значок перед заголовком - глиф цветом тона, без плашки (что за вид). */
  icon?: LucideIcon | undefined
  iconTone?: BadgeTone | undefined
  /**
   * Сворачивается до шапки: стрелка перед заголовком, нажимается вся строка заголовка (ADR
   * 0235). Свёрнутый - без содержимого и стоит плотно; раскрытый отходит от следующего воздухом.
   */
  collapse?: SectionCollapse | undefined
  /** У правого края шапки, после действий: кнопка справки (HelpButton). */
  help?: ReactNode | undefined
  /** Справа в шапке раздела: действие над всем разделом. */
  actions?: ReactNode | undefined
  size?: SectionSize | undefined
  children: ReactNode
}

export type SectionTitleProps = Pick<SectionProps, 'title' | 'count' | 'icon' | 'iconTone'>
