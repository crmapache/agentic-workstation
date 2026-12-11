import { X, CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { parseDay } from '@shared/task-clock'

import { Button } from '@agentic-workstation/ui/Button'
import { DateField } from '@agentic-workstation/ui/DateField'
import { IconButton } from '@agentic-workstation/ui/IconButton'

import styles from '../EntityModal.module.scss'
import type { GroupDayFieldProps } from '../EntityModal.types'
import {
  isoDay,
  fullDayLabel,
  weekdayNames,
  monthYearLabel,
  weekdayDayLabel,
} from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'

/**
 * День группы (ADR 0181): колонка недели стоит за свой день, и карточка, перенесённая в неё,
 * получает его сроком. Без дня - кнопка «поставить», с днём - календарь и крестик.
 */
export const GroupDayField = ({ day, onChange }: GroupDayFieldProps) => {
  const { t } = useTranslation()
  const now = useNow(false, 0)
  const today = new Date(now).setHours(0, 0, 0, 0)

  if (day === null)
    return (
      <div className={styles.row}>
        <Button
          variant="dashed"
          size="sm"
          icon={CalendarDays}
          onClick={() => onChange(isoDay(today))}>
          {t('tracker.entity.addDay')}
        </Button>
      </div>
    )

  // День не датой главный процесс не пропускает; пришёл всё же - подпись как записан, а
  // календарь открывается на сегодня.
  const value = parseDay(day)?.getTime() ?? null

  return (
    <div className={styles.row}>
      <DateField
        label={t('tracker.entity.day')}
        valueLabel={value === null ? day : weekdayDayLabel(value)}
        value={value ?? today}
        today={today}
        monthLabel={monthYearLabel}
        dayLabel={fullDayLabel}
        weekdayLabels={weekdayNames()}
        previousMonthLabel={t('tracker.cardModal.previousMonth')}
        nextMonthLabel={t('tracker.cardModal.nextMonth')}
        onChange={(next) => onChange(isoDay(next))}
      />
      <IconButton icon={X} label={t('tracker.entity.clearDay')} onClick={() => onChange(null)} />
    </div>
  )
}
