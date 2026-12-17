import clsx from 'clsx'

import styles from './Badge.module.scss'
import type { BadgeProps } from './Badge.types'
import { letterCase } from './Badge.utils'

/**
 * Метка состояния: точка цвета состояния и короткий текст. Статус в строке списка,
 * счётчик, «ahead 2» у ветки. Со значком - о чём метка: срок, приоритет, сценарий на
 * карточке. Это не кнопка - нажимать на неё нечего. Шире своего места не встаёт: длинный
 * текст режется многоточием. live - то, о чём метка, ещё пишется: метка дышит.
 */
export const Badge = ({
  tone = 'neutral',
  variant = 'marker',
  size = 'xs',
  icon: Icon,
  iconLabel,
  live = false,
  children,
}: BadgeProps) => (
  <span
    className={clsx(
      styles.badge,
      styles[tone],
      styles[variant],
      size === 'sm' && styles.sm,
      Icon && styles.withIcon,
      live && styles.live,
    )}>
    {Icon &&
      (iconLabel ? (
        <Icon className={styles.icon} role="img" aria-label={iconLabel} />
      ) : (
        <Icon className={styles.icon} aria-hidden />
      ))}
    <span className={styles.label} data-case={letterCase(children)}>
      {children}
    </span>
  </span>
)
