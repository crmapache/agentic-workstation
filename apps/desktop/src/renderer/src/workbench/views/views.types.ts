import type { ComponentType, LazyExoticComponent } from 'react'
import type { ParseKeys } from 'i18next'
import type { LucideIcon } from 'lucide-react'

import type { BarGroup } from '../../state/bar-buttons.types'

/**
 * Вид, который можно показать в боковой панели: иконка в полосе переключения и
 * компонент, который грузится при первом показе.
 */
export type ViewDescriptor<ViewId extends string> = {
  id: ViewId
  icon: LucideIcon
  labelKey: ParseKeys
  /** Слова, по которым вид находит поиск везде, кроме его имени (gmail - коннекторы). */
  keywords?: string[]
  /**
   * В какой группе полосы стоит кнопка: без группы - сверху, с тем, с чем работают весь день;
   * bottom - прижата к низу, то, что открывают изредка.
   */
  group?: BarGroup | undefined
  Component: LazyExoticComponent<ComponentType>
}
