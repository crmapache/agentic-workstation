import clsx from 'clsx'

import { letterCase } from '../Badge/Badge.utils'
import { IconPlaque } from '../IconPlaque/IconPlaque'
import styles from './Tile.module.scss'
import type { TileProps } from './Tile.types'

/**
 * Плитка-кнопка для сетки: иконка в плашке тона, заголовок, одна-две строки под ним и
 * состояние в правом верхнем углу. Нажатие открывает подробности рядом (лист, экран). name -
 * настоящее имя над заголовком, когда заголовок - пересказ (скилл харнесса, ADR 0235). Нижняя
 * строка стоит у низа плитки: в ряду плиток разной высоты она на одной линии. Плитки встают
 * сеткой в несколько колонок и переносятся - в отличие от Card, которая держит содержимое со
 * своими кнопками в себе (нажимается вся только с onPress), и MenuItem, который строка списка.
 */
export const Tile = ({
  icon,
  iconTone = 'neutral',
  name,
  title,
  description,
  wrapDescription = false,
  wrapTitle = false,
  meta,
  status,
  variant = 'solid',
  muted = false,
  selected = false,
  onClick,
}: TileProps) => (
  <button
    type="button"
    aria-pressed={selected}
    className={clsx(
      styles.tile,
      styles[variant],
      muted && styles.muted,
      selected && styles.selected,
    )}
    onClick={onClick}>
    {name && <span className={styles.name}>{name}</span>}
    <span className={styles.body}>
      <IconPlaque icon={icon} tone={iconTone} muted={muted} />
      <span className={styles.text}>
        <span className={clsx(styles.head, wrapTitle && styles.headWrap)}>
          <span
            className={clsx(styles.title, wrapTitle && styles.wrapTitle)}
            data-case={letterCase(title)}>
            {title}
          </span>
          {status && <span className={styles.status}>{status}</span>}
        </span>
        {description && (
          <span className={clsx(styles.description, wrapDescription && styles.wrap)}>
            {description}
          </span>
        )}
        {meta && <span className={styles.meta}>{meta}</span>}
      </span>
    </span>
  </button>
)
