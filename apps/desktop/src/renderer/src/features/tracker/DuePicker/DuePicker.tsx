import { X, Clock, CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { timeMinutes } from '@shared/tracker-repeat'

import { Button } from '@agentic-workstation/ui/Button'
import { DateField } from '@agentic-workstation/ui/DateField'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { TimeField } from '@agentic-workstation/ui/TimeField'

import { dueDayOf } from '../tracker.utils'
import { MINUTE_STEP, DEFAULT_TIME } from '../CardModal/CardModal.constants'
import {
  isoDay,
  fullDayLabel,
  weekdayNames,
  hhmmOfMinutes,
  monthYearLabel,
  weekdayDayLabel,
} from '../../../lib/dates.utils'
import { useTimeFieldMeridiem } from '../../../state/clock.hooks'
import styles from './DuePicker.module.scss'
import type { DuePickerProps } from './DuePicker.types'

/**
 * Срок трекера: день и, если нужно, время; оба убираются крестиком. Общий у карточки (её срок -
 * срок всего дела) и открытого комментария (когда проверить, ADR 0237).
 */
export const DuePicker = ({ due, today, addLabel, onChange }: DuePickerProps) => {
  const { t } = useTranslation()
  const meridiem = useTimeFieldMeridiem()

  const handleAddDate = () => onChange({ date: isoDay(today), time: null })
  const handleDate = (next: number) => {
    if (due) onChange({ ...due, date: isoDay(next) })
  }
  const handleClearDate = () => onChange(null)
  const handleAddTime = () => {
    if (due) onChange({ ...due, time: DEFAULT_TIME })
  }
  const handleTime = (minutes: number) => {
    if (due) onChange({ ...due, time: hhmmOfMinutes(minutes) })
  }
  const handleClearTime = () => {
    if (due) onChange({ ...due, time: null })
  }

  if (!due)
    return (
      <div className={styles.row}>
        <Button variant="dashed" size="sm" icon={CalendarDays} onClick={handleAddDate}>
          {addLabel ?? t('tracker.cardModal.addDate')}
        </Button>
      </div>
    )

  // Срок не датой главный процесс не пропускает; пришёл всё же - подпись как записана, а
  // календарь открывается на сегодня, а не на 1970-м.
  const day = dueDayOf(due)

  return (
    <div className={styles.row}>
      <DateField
        label={t('tracker.cardModal.date')}
        valueLabel={day === null ? due.date : weekdayDayLabel(day)}
        value={day ?? today}
        today={today}
        monthLabel={monthYearLabel}
        dayLabel={fullDayLabel}
        weekdayLabels={weekdayNames()}
        previousMonthLabel={t('tracker.cardModal.previousMonth')}
        nextMonthLabel={t('tracker.cardModal.nextMonth')}
        onChange={handleDate}
      />
      <IconButton icon={X} label={t('tracker.cardModal.clearDate')} onClick={handleClearDate} />
      {due.time === null ? (
        <Button variant="ghost" size="sm" icon={Clock} onClick={handleAddTime}>
          {t('tracker.cardModal.addTime')}
        </Button>
      ) : (
        <>
          <TimeField
            meridiem={meridiem}
            label={t('tracker.cardModal.time')}
            hourLabel={t('tracker.cardModal.hour')}
            minuteLabel={t('tracker.cardModal.minute')}
            value={timeMinutes(due.time)}
            minuteStep={MINUTE_STEP}
            onChange={handleTime}
          />
          <IconButton icon={X} label={t('tracker.cardModal.clearTime')} onClick={handleClearTime} />
        </>
      )}
    </div>
  )
}
