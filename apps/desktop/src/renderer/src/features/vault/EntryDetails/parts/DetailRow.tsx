import clsx from 'clsx'

import styles from '../EntryDetails.module.scss'
import type { DetailRowProps } from '../EntryDetails.types'

/** Строка записи на чтение: подпись над значением слева, кнопки (показать, копировать) справа. */
export const DetailRow = ({
  label,
  monoLabel = false,
  children,
  top = false,
  actions,
}: DetailRowProps) => (
  <div className={clsx(styles.row, top && styles.top)}>
    <div className={styles.rowText}>
      <span className={clsx(styles.rowLabel, monoLabel && styles.mono)}>{label}</span>
      <div className={styles.rowValue}>{children}</div>
    </div>
    {actions && <div className={styles.rowActions}>{actions}</div>}
  </div>
)
