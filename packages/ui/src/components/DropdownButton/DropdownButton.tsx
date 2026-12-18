import clsx from 'clsx'

import { letterCase } from '../Badge/Badge.utils'
import { MenuChevron } from '../MenuChevron/MenuChevron'
import { CHEVRON_SIZE } from './DropdownButton.constants'
import styles from './DropdownButton.module.scss'
import type { DropdownButtonProps } from './DropdownButton.types'

/**
 * Тихая кнопка с текущим значением и стрелкой вниз: открывает список, из которого
 * выбирают (проект, ветка; в размере sm - модель, усилие и режим под полем ввода). Открытый
 * список (aria-expanded) меняет стрелку на «вверх» (MenuChevron). Без стрелки (chevron false) -
 * значение, которое и так читается выбором: дата между стрелками. Сам список рисует тот, кто
 * кнопку поставил. Длинное значение режется многоточием.
 */
export const DropdownButton = ({
  label,
  labelContent,
  leading,
  menuLabel,
  size = 'md',
  chevron = true,
  type = 'button',
  'aria-expanded': expanded,
  ...rest
}: DropdownButtonProps) => (
  <button
    type={type}
    aria-haspopup="menu"
    aria-label={`${menuLabel}: ${label}`}
    aria-expanded={expanded}
    className={clsx(styles.dropdownButton, styles[size])}
    {...rest}>
    {leading}
    <span className={styles.label} data-case={letterCase(labelContent ?? label)}>
      {labelContent ?? label}
    </span>
    {chevron && <MenuChevron expanded={expanded} size={CHEVRON_SIZE[size]} />}
  </button>
)
