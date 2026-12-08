import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { READING_ICON_SIZE } from '../ScenarioReadings.constants'
import styles from '../ScenarioReadings.module.scss'
import type { ReadingProps } from '../ScenarioReadings.types'

/**
 * Одно показание. В столбике со знаком подпись - в подсказке и имени знака: столбик стоит у края
 * узкой строки очереди, и слова «active», «tokens» съели бы её ширину. Знак там - после значения:
 * столбик прижат вправо, и знаки всех строк стоят одной линией у самого края.
 */
export const Reading = ({ reading, layout }: ReadingProps) => {
  const Icon = reading.icon

  if (layout === 'column' && Icon) {
    return (
      <Tooltip label={reading.label}>
        <span className={styles.reading}>
          <span className={styles.value}>{reading.value}</span>
          <Icon
            className={styles.icon}
            size={READING_ICON_SIZE}
            role="img"
            aria-label={reading.label}
          />
        </span>
      </Tooltip>
    )
  }

  return (
    <span className={styles.reading}>
      <span className={styles.label}>{reading.label}</span>
      <span className={styles.value}>{reading.value}</span>
    </span>
  )
}
