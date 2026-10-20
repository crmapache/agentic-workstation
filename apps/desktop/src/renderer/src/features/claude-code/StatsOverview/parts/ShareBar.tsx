import clsx from 'clsx'

import styles from '../StatsOverview.module.scss'
import type { ShareBarProps } from '../StatsOverview.types'

/**
 * Доля полосой: дорожка и заливка на долю от самого большого (инструмент, проект). bare -
 * одна заливка, кусок общей полосы долей (добавлено против удалённого, модели).
 */
export const ShareBar = ({ share, className, bare = false }: ShareBarProps) => {
  const fill = (
    <span
      className={clsx(styles.fill, className)}
      // eslint-disable-next-line no-restricted-syntax -- ширина - сама доля из данных
      style={{ width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }}
    />
  )

  return bare ? fill : <span className={styles.track}>{fill}</span>
}
