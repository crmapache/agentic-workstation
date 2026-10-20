import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import styles from '../StatsOverview.module.scss'
import type { OverviewPartProps } from '../StatsOverview.types'
import { dayNote, hourTip } from '../StatsOverview.utils'
import { duration, shortDate } from '../../stats-format.utils'
import { HOUR_MINUTES } from '../../stats.constants'
import { StatsHourBars } from '../../StatsHourBars/StatsHourBars'
import { StatsLineChart } from '../../StatsLineChart/StatsLineChart'

const minutesScale = (minutes: number) => `${Math.round(minutes)}m`

const hoursTick = (hours: number) => `${hours}h`

const hoursTip = (hours: number) => duration(hours * HOUR_MINUTES)

/**
 * Часы в панели: на одном дне - часы этого дня столбиками (линия из одной точки ничего не
 * рисует), на диапазоне - часы на день линией и среднее справа - по всем календарным дням,
 * как «в день» у плитки времени.
 */
export const HoursCard = ({ overview }: OverviewPartProps) => {
  const { t } = useTranslation()
  const { oneDay, dayHours, hours } = overview

  if (oneDay) {
    const title = t('claudeCode.stats.hours.today')

    return (
      <Card size="sm" title={title} description={dayNote(overview, t)}>
        <StatsHourBars
          values={dayHours.hours}
          top={Math.max(HOUR_MINUTES, dayHours.top)}
          peaks={dayHours.peaks}
          scale={minutesScale}
          tip={(hour, minutes) => hourTip(hour, minutes, dayHours.peaks, t)}
          label={title}
          series="time"
        />
      </Card>
    )
  }

  const title = t('claudeCode.stats.hours.aDay')

  return (
    <Card
      size="sm"
      title={title}
      description={
        hours.longest
          ? t('claudeCode.stats.hours.longest', {
              value: duration(hours.longest.value),
              date: shortDate(hours.longest.date),
            })
          : t('claudeCode.stats.hours.noDay')
      }
      actions={
        <span className={styles.aside}>
          {t('claudeCode.stats.hours.average', { value: duration(hours.average) })}
        </span>
      }>
      <StatsLineChart
        dates={hours.dates}
        values={hours.hours}
        label={title}
        floor={1}
        tick={hoursTick}
        tip={hoursTip}
        series="time"
      />
    </Card>
  )
}
