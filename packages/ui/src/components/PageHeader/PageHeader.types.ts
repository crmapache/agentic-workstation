import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

import type { BadgeTone } from '../Badge/Badge.types'
import type { HelpContent } from '../HelpButton/HelpButton.types'

/**
 * md - шапка вида в середине окна: плитка иконки и крупный заголовок. sm - шапка вида боковой
 * панели (дерево файлов, как «Project» в WebStorm): заголовок мельче, без плитки, кнопки рядом
 * плотнее. Полоса - той же высоты: линия под ней идёт вровень с вкладками редактора.
 */
export type PageHeaderSize = 'md' | 'sm'

export type PageHeaderProps = {
  /** Иконка вида - та же, что у него в полосе видов. */
  icon?: LucideIcon | undefined
  iconTone?: BadgeTone | undefined
  title: string
  /**
   * У правого края, после действий: что это за вид. Кнопку «?» шапка рисует сама, ростом с её ряд
   * (ADR 0227): своя HelpButton в шапке была мельче кнопок рядом.
   */
  help?: HelpContent | undefined
  /**
   * Справа: главное действие вида. Кнопки - размера ряда: в шапке md - md (так по умолчанию у
   * Button и IconButton), в шапке sm - `size="sm"`.
   */
  actions?: ReactNode | undefined
  /**
   * Нижний ряд под линией полосы, на подложке шапки и со своей линией снизу: вкладки или фильтры,
   * которые меняют весь вид. Части ряда расходятся по краям: одна - слева, две - слева и справа.
   */
  toolbar?: ReactNode | undefined
  size?: PageHeaderSize | undefined
}
