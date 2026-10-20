import { useRef, useMemo, useState } from 'react'
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'

import { shortDate } from '../stats-format.utils'
import { useElementWidth } from '../stats-layout.hooks'
import { heatMap } from '../stats-series.utils'
import { HEAT_WEEKS, HEAT_GAP_PX, HEAT_CELL_PX } from '../stats.constants'
import { DAY_LABELS, HEAT_LEVELS } from './StatsHeatmap.constants'
import styles from './StatsHeatmap.module.scss'
import type { HeatDay, StatsHeatmapProps } from './StatsHeatmap.types'

/**
 * Календарь рабочих дней: столбец - неделя, ячейка - день, тон - насколько день занят.
 * Новейшая неделя всегда у правого края, а уходят за левый самые старые. Столбцов - сколько
 * влезает в ширину, но не меньше года: календарь, обрывающийся посреди карточки, читается
 * как «дальше ничего нет». Под рукой - день и его минуты вместо строки «когда работаешь».
 */
export const StatsHeatmap = ({ view, sentence }: StatsHeatmapProps) => {
  const { t } = useTranslation()
  const scroll = useRef<HTMLDivElement>(null)
  const width = useElementWidth(scroll)
  const [hover, setHover] = useState<HeatDay | null>(null)
  const weeks = Math.max(
    HEAT_WEEKS,
    Math.ceil((width + HEAT_GAP_PX) / (HEAT_CELL_PX + HEAT_GAP_PX)),
  )
  const columns = useMemo(() => heatMap(view, weeks).reverse(), [view, weeks])

  const handleLeave = () => setHover(null)

  return (
    <div className={styles.statsHeatmap}>
      <div className={styles.calendar}>
        <div className={styles.days} aria-hidden>
          {DAY_LABELS.map((label, index) => (
            <span key={index}>{label}</span>
          ))}
        </div>
        <div ref={scroll} className={styles.scroll} onMouseLeave={handleLeave}>
          <div className={styles.grid} role="img" aria-label={sentence}>
            {columns.flatMap((week) =>
              week.map((cell) => (
                <span
                  key={cell.date}
                  className={clsx(
                    styles.cell,
                    cell.ahead ? styles.ahead : styles[`level${cell.level}`],
                  )}
                  onMouseEnter={() => setHover(cell.ahead ? null : cell)}
                />
              )),
            )}
          </div>
        </div>
      </div>
      <div className={styles.footer}>
        <span className={styles.sentence}>
          {hover
            ? t('claudeCode.stats.calendar.day', {
                date: shortDate(hover.date),
                count: hover.minutes,
              })
            : sentence}
        </span>
        <span className={styles.legend} aria-hidden>
          <span>{t('claudeCode.stats.calendar.quiet')}</span>
          {HEAT_LEVELS.map((level) => (
            <span key={level} className={clsx(styles.swatch, styles[`level${level}`])} />
          ))}
          <span>{t('claudeCode.stats.calendar.busy')}</span>
        </span>
      </div>
    </div>
  )
}
