import styles from '../ScenarioReadings.module.scss'
import type { ReadingProps } from '../ScenarioReadings.types'

/** Одно показание строкой окна прогона: тихая подпись и значение. */
export const Reading = ({ reading }: ReadingProps) => (
  <span className={styles.reading}>
    <span className={styles.label}>{reading.label}</span>
    <span className={styles.value}>{reading.value}</span>
  </span>
)
