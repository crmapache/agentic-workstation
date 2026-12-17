import { Fragment } from 'react'
import clsx from 'clsx'

import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import { READINGS_SEPARATOR } from '../ScenarioReadings.constants'
import styles from '../ScenarioReadings.module.scss'
import type { ReadingsLineProps } from '../ScenarioReadings.types'

/**
 * Показания одной строкой значений через точку: «1:00:02 · 61.0M tokens · $36.24». Подписи
 * («Active time · Tokens · Cost») - в подсказке: строка стоит сразу за именем сценария, и слова
 * «active», «cost» удлинили бы её вдвое. Строка - одна подпись (cap-centered): встаёт серединой
 * заглавных на середину ряда, как имя и метка рядом.
 */
export const ReadingsLine = ({ readings, strong }: ReadingsLineProps) => (
  <Tooltip label={readings.map((reading) => reading.label).join(READINGS_SEPARATOR)}>
    <span className={clsx(styles.line, strong && styles.strong)}>
      {readings.map((reading, index) => (
        <Fragment key={reading.key}>
          {index > 0 && READINGS_SEPARATOR}
          <span className={styles.lineValue}>{reading.value}</span>
          {reading.unit && ` ${reading.unit}`}
        </Fragment>
      ))}
    </span>
  </Tooltip>
)
