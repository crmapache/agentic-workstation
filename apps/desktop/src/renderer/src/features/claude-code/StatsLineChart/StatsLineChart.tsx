import type { MouseEvent } from 'react'
import { useRef, useState } from 'react'
import clsx from 'clsx'

import { shortDate } from '../stats-format.utils'
import { useElementWidth } from '../stats-layout.hooks'
import {
  PAD_TOP,
  PAD_LEFT,
  TICK_GAP,
  PAD_RIGHT,
  PAD_BOTTOM,
  TIP_OFFSET,
  CHART_HEIGHT,
  MAX_X_LABELS,
  X_LABEL_ROOM,
  TICK_BASELINE,
  LABEL_BASELINE,
  TIP_FLIP_SHARE,
  LAST_DOT_RADIUS,
  HOVER_DOT_RADIUS,
} from './StatsLineChart.constants'
import styles from './StatsLineChart.module.scss'
import type { StatsLineChartProps } from './StatsLineChart.types'
import { ticksOf, scaleTop, monotonePath } from './StatsLineChart.utils'

/**
 * Цифра на день - одна мягкая линия с плоской заливкой под ней: часы в панели, токены.
 * Один рисунок на обе карточки, чтобы они читались парой: те же дни под той же сеткой,
 * другой ряд и другая шкала. Рисуется руками в SVG - библиотека графиков ради одной линии
 * была бы самым тяжёлым в панели.
 */
export const StatsLineChart = ({
  dates,
  values,
  label,
  floor,
  tick,
  tip,
  series,
}: StatsLineChartProps) => {
  const box = useRef<HTMLDivElement>(null)
  const width = useElementWidth(box)
  const [hover, setHover] = useState<number | null>(null)
  const count = dates.length
  const top = scaleTop(values, floor)
  const plotWidth = Math.max(0, width - PAD_LEFT - PAD_RIGHT)
  const plotHeight = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM
  const floorY = PAD_TOP + plotHeight
  const xOf = (index: number) =>
    PAD_LEFT + (count <= 1 ? plotWidth / 2 : (index / (count - 1)) * plotWidth)
  const yOf = (value: number) => floorY - (Math.min(top, Math.max(0, value)) / top) * plotHeight
  const points = values.map((value, index) => ({ x: xOf(index), y: yOf(value) }))
  const line = monotonePath(points)
  const last = points.at(-1)
  const area = points[0] && last ? `${line} L${last.x} ${floorY} L${points[0].x} ${floorY} Z` : ''
  const labelEvery = Math.max(
    1,
    Math.ceil(count / Math.max(2, Math.min(MAX_X_LABELS, Math.floor(plotWidth / X_LABEL_ROOM)))),
  )
  const hovered = hover === null ? null : (dates[hover] ?? null)
  const tipX = hover === null ? 0 : xOf(hover)

  const handleMove = (event: MouseEvent<SVGSVGElement>) => {
    if (count === 0 || plotWidth <= 0) return

    const x = event.clientX - event.currentTarget.getBoundingClientRect().left - PAD_LEFT
    const index = count <= 1 ? 0 : Math.round((x / plotWidth) * (count - 1))

    setHover(Math.max(0, Math.min(count - 1, index)))
  }

  const handleLeave = () => setHover(null)

  return (
    <div ref={box} className={clsx(styles.statsLineChart, styles[series])}>
      {width > 0 && (
        // eslint-disable-next-line no-restricted-syntax -- график - данные, а не иконка
        <svg
          className={styles.svg}
          viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
          width={width}
          height={CHART_HEIGHT}
          role="img"
          aria-label={label}
          onMouseMove={handleMove}
          onMouseLeave={handleLeave}>
          {ticksOf(top).map((value) => (
            <g key={value}>
              <line
                className={styles.grid}
                x1={PAD_LEFT}
                x2={width - PAD_RIGHT}
                y1={yOf(value)}
                y2={yOf(value)}
              />
              <text
                className={styles.tick}
                x={PAD_LEFT - TICK_GAP}
                y={yOf(value) + TICK_BASELINE}
                textAnchor="end">
                {tick(value)}
              </text>
            </g>
          ))}
          <line
            className={styles.axis}
            x1={PAD_LEFT}
            x2={width - PAD_RIGHT}
            y1={floorY}
            y2={floorY}
          />
          {dates.map((date, index) =>
            index % labelEvery === 0 &&
            (count - 1 - index >= labelEvery / 2 || index === count - 1) ? (
              <text
                key={date}
                className={styles.tick}
                x={xOf(index)}
                y={CHART_HEIGHT - LABEL_BASELINE}
                textAnchor={index === 0 ? 'start' : index === count - 1 ? 'end' : 'middle'}>
                {shortDate(date)}
              </text>
            ) : null,
          )}
          <path className={styles.area} d={area} />
          <path className={styles.line} d={line} />
          {last && <circle className={styles.dot} cx={last.x} cy={last.y} r={LAST_DOT_RADIUS} />}
          {hover !== null && (
            <g>
              <line className={styles.guide} x1={tipX} x2={tipX} y1={PAD_TOP} y2={floorY} />
              <circle
                className={styles.dot}
                cx={tipX}
                cy={yOf(values[hover] ?? 0)}
                r={HOVER_DOT_RADIUS}
              />
            </g>
          )}
        </svg>
      )}
      {hover !== null && hovered && (
        <div
          className={styles.tip}
          // eslint-disable-next-line no-restricted-syntax -- подсказка идёт за рукой по графику
          style={
            tipX > width * TIP_FLIP_SHARE
              ? { right: width - tipX + TIP_OFFSET }
              : { left: tipX + TIP_OFFSET }
          }>
          <span className={styles.tipTitle}>{shortDate(hovered)}</span>
          <span>{tip(values[hover] ?? 0)}</span>
        </div>
      )}
    </div>
  )
}
