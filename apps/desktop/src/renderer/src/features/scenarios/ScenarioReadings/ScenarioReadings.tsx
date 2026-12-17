import styles from './ScenarioReadings.module.scss'
import type { ScenarioReadingsProps } from './ScenarioReadings.types'
import { Reading } from './parts/Reading'
import { ReadingsLine } from './parts/ReadingsLine'

/**
 * Показания прогона - сколько работал, токены, деньги, когда начат: значение консольным шрифтом и
 * ровными цифрами. Строкой с тихими подписями - в окне прогона, одними значениями через точку -
 * в строке и шапке очереди (ADR 0231). Одни на оба места, чтобы одни и те же цифры читались
 * одинаково.
 */
export const ScenarioReadings = ({
  readings,
  layout = 'row',
  strong = false,
}: ScenarioReadingsProps) =>
  layout === 'line' ? (
    <ReadingsLine readings={readings} strong={strong} />
  ) : (
    <div className={styles.scenarioReadings}>
      {readings.map((reading) => (
        <Reading key={reading.key} reading={reading} />
      ))}
    </div>
  )
