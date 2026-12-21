import clsx from 'clsx'

import styles from './Popover.module.scss'
import type { PopoverProps } from './Popover.types'

/**
 * Всплывающая панель: меню проекта, меню ветки, поиск везде. Держится на Popover API
 * браузера: верхний слой, закрытие по клику мимо и по Esc, привязка к кнопке через
 * CSS anchor positioning - без своего кода позиционирования. Связку с кнопкой даёт
 * usePopover, с полем ввода - useFieldPopover.
 */
export const Popover = ({
  id,
  ref,
  onToggle,
  dismiss = 'auto',
  width = 'md',
  placement = 'anchor',
  children,
}: PopoverProps) => (
  <div
    id={id}
    ref={ref}
    popover={dismiss}
    className={clsx(styles.popover, styles[width], styles[placement])}
    onToggle={onToggle}>
    {children}
  </div>
)
