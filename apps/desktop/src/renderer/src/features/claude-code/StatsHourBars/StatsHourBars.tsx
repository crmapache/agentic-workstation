import { useState } from 'react'
import clsx from 'clsx'

import { clock } from '../stats-format.utils'
import { BAR_LINES, TICK_EVERY, MIN_BAR_SHARE } from './StatsHourBars.constants'
import styles from './StatsHourBars.module.scss'
import type { StatsHourBarsProps } from './StatsHourBars.types'

/**
 * Часы одного дня: столбик на час, полночь слева, высота - что час вместил (минуты в
 * панели, токены). Это и есть карточка на диапазоне «сегодня»: линия дней из одной точки
 * ничего не рисует, а часы говорят, когда шла работа. Самые занятые часы горят - все, кто
 * дотянулся до рекорда, а не первый из них.
 */
export const StatsHourBars = ({
  values,
  top,
  peaks,
  scale,
  tip,
  label,
  series,
}: StatsHourBarsProps) => {
  const [hover, setHover] = useState<number | null>(null)

  const handleLeave = () => setHover(null)

  return (
    <div className={clsx(styles.statsHourBars, styles[series])} role="img" aria-label={label}>
      <div className={styles.plot} onMouseLeave={handleLeave}>
        {BAR_LINES.map((share) => (
          <span
            key={share}
            className={clsx(styles.line, share === 0 && styles.floor)}
            // eslint-disable-next-line no-restricted-syntax -- высота линии - доля шкалы
            style={{ bottom: `${share * 100}%` }}>
            <span className={styles.scale}>{scale(top * share)}</span>
          </span>
        ))}
        <div className={styles.bars}>
          {values.map((value, hour) => (
            <span key={hour} className={styles.slot} onMouseEnter={() => setHover(hour)}>
              {value > 0 && (
                <span
                  className={clsx(styles.bar, peaks.includes(hour) && styles.peak)}
                  // eslint-disable-next-line no-restricted-syntax -- высота столбика - сама цифра часа
                  style={{ height: `${Math.max(MIN_BAR_SHARE, value / Math.max(top, 1)) * 100}%` }}
                />
              )}
            </span>
          ))}
        </div>
        {hover !== null && (
          <span
            className={styles.tip}
            // eslint-disable-next-line no-restricted-syntax -- подсказка стоит над часом под рукой
            style={{ left: `${((hover + 0.5) / values.length) * 100}%` }}>
            {tip(hover, values[hover] ?? 0)}
          </span>
        )}
      </div>
      <div className={styles.ticks}>
        {values.map((_, hour) => (
          <span key={hour} className={styles.hourTick}>
            {hour % TICK_EVERY === 0 ? clock(hour) : ''}
          </span>
        ))}
      </div>
    </div>
  )
}
