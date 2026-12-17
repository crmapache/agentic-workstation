import { useTranslation } from 'react-i18next'

import { PeriodNavigator } from '@agentic-workstation/ui/PeriodNavigator'
import type { PeriodStep } from '@agentic-workstation/ui/PeriodNavigator.types'

import type { StatisticsNavigatorProps } from '../StatisticsView.types'
import { periodLabelOf } from '../StatisticsView.utils'
import {
  startOfDay,
  hasEarlierOf,
  pickedLastDayOf,
  steppedLastDayOf,
} from '../../statistics-period.utils'
import { PERIOD_DAYS } from '../../statistics.constants'
import { useStatisticsStore } from '../../statistics.store'
import { fullDayLabel, weekdayNames, monthYearLabel } from '../../../../lib/dates.utils'

/**
 * Листание периода статистики (PeriodNavigator, ADR 0218): стрелки - соседний период той же
 * длины, дата - календарь, где выбирают последний день периода (у 7 и 30 дней он подсвечивает
 * весь отрезок), «Today» - к сегодняшнему. Назад - пока раньше есть данные, вперёд - до сегодня.
 * У всего времени листать некуда - навигатора нет.
 */
export const StatisticsNavigator = ({ range, dataStart }: StatisticsNavigatorProps) => {
  const { t } = useTranslation()
  const period = useStatisticsStore((state) => state.period)
  const setLastDay = useStatisticsStore((state) => state.setLastDay)

  if (period === 'all') return null

  const isToday = range.lastDay === range.today
  const label = periodLabelOf(period, range, {
    range: (from, to) => t('statistics.navigator.range', { from, to }),
  })

  const handleStep = (step: PeriodStep) => setLastDay(steppedLastDayOf(period, range, step))
  const handlePick = (day: number) => setLastDay(pickedLastDayOf(day, range.today))

  return (
    <PeriodNavigator
      label={label}
      pickLabel={t('statistics.navigator.pick')}
      todayLabel={t('statistics.navigator.today')}
      previousLabel={t(`statistics.navigator.previous.${period}`)}
      nextLabel={t(`statistics.navigator.next.${period}`)}
      atToday={isToday}
      hasPrevious={hasEarlierOf(range, dataStart)}
      hasNext={!isToday}
      onToday={() => setLastDay(null)}
      onStep={handleStep}
      onPick={handlePick}
      value={range.lastDay}
      span={PERIOD_DAYS[period]}
      today={range.today}
      min={dataStart === null ? undefined : startOfDay(dataStart)}
      max={range.today}
      monthLabel={monthYearLabel}
      dayLabel={fullDayLabel}
      weekdayLabels={weekdayNames()}
      previousMonthLabel={t('statistics.navigator.previousMonth')}
      nextMonthLabel={t('statistics.navigator.nextMonth')}
    />
  )
}
