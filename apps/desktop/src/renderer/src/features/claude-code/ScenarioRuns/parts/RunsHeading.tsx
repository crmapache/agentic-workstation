import styles from '../ScenarioRuns.module.scss'
import type { RunsHeadingProps } from '../ScenarioRuns.types'

/** Заголовок раздела полосы прогонов: подпись капсом, пояснение в полстроки и черта до края. */
export const RunsHeading = ({ label, note }: RunsHeadingProps) => (
  <div className={styles.heading}>
    <span className={styles.headingLabel}>{label}</span>
    {note && <span className={styles.headingNote}>{note}</span>}
    <span className={styles.headingLine} aria-hidden />
  </div>
)
