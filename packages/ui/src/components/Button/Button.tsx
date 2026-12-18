import clsx from 'clsx'

import { letterCase } from '../Badge/Badge.utils'
import { MenuChevron } from '../MenuChevron/MenuChevron'
import { BUTTON_ICON_SIZE, BUTTON_CHEVRON_SIZE, BUTTON_ICON_STROKE_WIDTH } from './Button.constants'
import styles from './Button.module.scss'
import type { ButtonProps } from './Button.types'

/**
 * Кнопка с текстом: действие в тосте, пустом состоянии, диалоге. primary - главное
 * действие (тонированное оранжевым), secondary - рядом с главным, ghost - тихое, danger -
 * необратимое (удалить), тонированное красным, dashed - приглашение добавить (рамка пунктиром),
 * tinted - действие внутри цветной плашки, в её тоне. menu - открывает меню действий: стрелка
 * справа, открытое меню (aria-expanded) держит кнопку нажатой и ставит стрелку вверх
 * (MenuChevron). Кнопка только с иконкой - IconButton.
 * Простой текст встаёт серединой заглавных (из одних строчных - строчных) по середине кнопки
 * (ADR 0184); сложное содержимое (подсказка клавиши, счётчик) - как есть, рядами с зазором.
 */
export const Button = ({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  icon: Icon,
  menu = false,
  children,
  'aria-expanded': expanded,
  ...rest
}: ButtonProps) => (
  <button
    type={type}
    aria-haspopup={menu ? 'menu' : undefined}
    aria-expanded={expanded}
    className={clsx(styles.button, styles[variant], styles[size])}
    {...rest}>
    {Icon && (
      <Icon
        className={styles.icon}
        size={BUTTON_ICON_SIZE[size]}
        strokeWidth={BUTTON_ICON_STROKE_WIDTH}
        aria-hidden
      />
    )}
    {typeof children === 'string' || typeof children === 'number' ? (
      <span className={styles.label} data-case={letterCase(children)}>
        {children}
      </span>
    ) : (
      children
    )}
    {menu && (
      <MenuChevron
        expanded={expanded}
        size={BUTTON_CHEVRON_SIZE[size]}
        tinted={variant === 'tinted'}
      />
    )}
  </button>
)
