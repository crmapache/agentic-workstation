import clsx from 'clsx'

import { ROW_SIGNS } from '../ProjectOnlyCard.constants'
import styles from '../ProjectOnlyCard.module.scss'
import type { FileDiffProps } from '../ProjectOnlyCard.types'

/** Чем HARNESS.md отличается от подтверждённой версии: строки с номерами нынешнего файла. */
export const FileDiff = ({ rows }: FileDiffProps) => (
  <div className={styles.diff}>
    {rows.map((row, index) => (
      <div key={index} className={clsx(styles.line, styles[row.kind])}>
        <span className={styles.number}>
          {row.kind === 'same' || row.kind === 'add' ? row.line : ''}
        </span>
        <span className={styles.sign}>{ROW_SIGNS[row.kind]}</span>
        <span className={styles.text}>{row.text}</span>
      </div>
    ))}
  </div>
)
