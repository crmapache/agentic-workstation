import { clsx } from 'clsx'

import { WEEK_DEMO, BOARD_DEMO, WEEK_DEMO_TODAY } from '../NewList.constants'
import styles from '../NewList.module.scss'
import type { TemplatePreviewProps } from '../NewList.types'

const cards = (count: number) =>
  Array.from({ length: count }, (_, index) => <span key={index} className={styles.demoCard} />)

/** Схема шаблона: недели рядами с днями или колонки канбана. Рисунок, а не данные. */
export const TemplatePreview = ({ template }: TemplatePreviewProps) => (
  <span className={styles.preview} aria-hidden>
    {template === 'week' ? (
      WEEK_DEMO.map((days, week) => (
        <span key={week} className={styles.demoRow}>
          {days.map((count, day) => (
            <span
              key={day}
              className={clsx(
                styles.demoColumn,
                week === 0 && day === WEEK_DEMO_TODAY && styles.demoToday,
              )}>
              {cards(count)}
            </span>
          ))}
        </span>
      ))
    ) : (
      <span className={clsx(styles.demoRow, styles.demoBoard)}>
        {BOARD_DEMO.map((count, column) => (
          <span
            key={column}
            className={clsx(
              styles.demoColumn,
              column === BOARD_DEMO.length - 1 && styles.demoDone,
            )}>
            {cards(count)}
          </span>
        ))}
      </span>
    )}
  </span>
)
