import clsx from 'clsx'

import { AVATAR_ICON_SIZE, AVATAR_ICON_STROKE_WIDTH } from './Avatar.constants'
import styles from './Avatar.module.scss'
import type { AvatarProps } from './Avatar.types'

/**
 * Цветной квадрат с инициалами или знаком (icon): значок проекта в шапке, меню и плашках (sm), у
 * строки «чьё» в уведомлении (xs), в ряду кнопок-значков (md) и на месте плашки окна (lg). Декоративный: рядом всегда есть
 * имя текстом. Знак в крупной плашке - IconPlaque.
 */
export const Avatar = ({ initials, icon: Icon, tone, size = 'sm' }: AvatarProps) => (
  <span aria-hidden className={clsx(styles.avatar, styles[size], styles[`tone${tone}`])}>
    {Icon ? (
      <Icon size={AVATAR_ICON_SIZE[size]} strokeWidth={AVATAR_ICON_STROKE_WIDTH} />
    ) : (
      initials
    )}
  </span>
)
