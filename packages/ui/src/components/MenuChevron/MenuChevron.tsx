import clsx from 'clsx'
import { ChevronUp, ChevronDown } from 'lucide-react'

import { MENU_CHEVRON_STROKE_WIDTH } from './MenuChevron.constants'
import styles from './MenuChevron.module.scss'
import type { MenuChevronProps } from './MenuChevron.types'

/**
 * Стрелка кнопки, которая открывает список или меню (DropdownButton, SelectField, Button menu):
 * вниз - закрыт, вверх - открыт. Стрелки меняются на месте - одна гаснет и сжимается, другая в то
 * же время проступает и вырастает (ADR 0235); переворот на 180° выглядел грубо. Раскрытие строки
 * (Disclosure, дерево) - не сюда: там стрелка поворачивается вправо-вниз.
 */
export const MenuChevron = ({ expanded, size, tinted = false }: MenuChevronProps) => (
  <span
    aria-hidden
    className={clsx(
      styles.chevron,
      tinted && styles.tinted,
      (expanded === true || expanded === 'true') && styles.open,
    )}>
    <ChevronDown className={styles.down} size={size} strokeWidth={MENU_CHEVRON_STROKE_WIDTH} />
    <ChevronUp className={styles.up} size={size} strokeWidth={MENU_CHEVRON_STROKE_WIDTH} />
  </span>
)
