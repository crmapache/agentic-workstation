import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Card } from '@amazing-ide/ui/Card'

import type { CalendarCardProps } from '../StatsOverview.types'
import { workSentence } from '../StatsOverview.utils'
import { StatsHeatmap } from '../../StatsHeatmap/StatsHeatmap'

/** Когда работаешь: календарь минут по дням и строка о днях недели и часах, где работа. */
export const CalendarCard = ({ view }: CalendarCardProps) => {
  const { t } = useTranslation()
  const sentence = useMemo(() => workSentence(view.days, t), [view.days, t])

  return (
    <Card
      size="sm"
      title={t('claudeCode.stats.calendar.title')}
      description={t('claudeCode.stats.calendar.note')}>
      <StatsHeatmap view={view} sentence={sentence} />
    </Card>
  )
}
