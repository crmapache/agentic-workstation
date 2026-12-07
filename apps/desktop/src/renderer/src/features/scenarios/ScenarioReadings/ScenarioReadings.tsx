import clsx from 'clsx'

import styles from './ScenarioReadings.module.scss'
import type { ScenarioReadingsProps } from './ScenarioReadings.types'
import { Reading } from './parts/Reading'

/**
 * Показания прогона - сколько работал, токены, деньги, когда начат: значение консольным шрифтом и
 * ровными цифрами. Строкой с тихими подписями - в окне прогона, столбиком со знаками - у правого
 * края строки очереди. Одни на оба места, чтобы одни и те же цифры читались одинаково.
 */
export const ScenarioReadings = ({ readings, layout = 'row' }: ScenarioReadingsProps) => (
  <div className={clsx(styles.scenarioReadings, layout === 'column' && styles.column)}>
    {readings.map((reading) => (
      <Reading key={reading.key} reading={reading} layout={layout} />
    ))}
  </div>
)
