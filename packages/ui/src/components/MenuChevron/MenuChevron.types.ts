import type { AriaAttributes } from 'react'

export type MenuChevronProps = {
  /** aria-expanded кнопки: true (или 'true') - список открыт, стрелка смотрит вверх. */
  expanded: AriaAttributes['aria-expanded']
  /** Размер глифа - тот, что у кнопки (подсказка мельче её иконки). */
  size: number
  /** Кнопка в тоне цветной плашки: стрелка тише её текста, но в том же тоне, а не серая. */
  tinted?: boolean | undefined
}
