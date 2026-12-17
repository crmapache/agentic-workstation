import { useTranslation } from 'react-i18next'

import { TASK_REPEATS } from '@shared/tasks'
import type { TaskRepeat } from '@shared/tasks'

import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'
import { DateField } from '@agentic-workstation/ui/DateField'
import { Tabs } from '@agentic-workstation/ui/Tabs'
import { TimeField } from '@agentic-workstation/ui/TimeField'

import styles from '../TaskModal.module.scss'
import type { ScheduleFieldsProps } from '../TaskModal.types'
import { MONTH_DAYS, CLOCK_TICK_MS } from '../../tasks.constants'
import {
  fullDayLabel,
  weekdayNames,
  monthYearLabel,
  weekdayDayLabel,
} from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'
import { useTimeFieldMeridiem } from '../../../../state/clock.hooks'
import { IntervalFields } from './IntervalFields'
import { NextRunNote } from './NextRunNote'
import { WeekdayChips } from './WeekdayChips'

/**
 * Ритм задания: вкладками - вручную, один раз, с шагом, каждый день, по дням недели, раз в месяц;
 * под ними - то, что этому ритму нужно (день, шаг и окна, дни недели, число месяца, время). Внизу -
 * когда задание пойдёт в следующий раз.
 */
export const ScheduleFields = ({ schedule, skipAt, onChange }: ScheduleFieldsProps) => {
  const { t } = useTranslation()
  const meridiem = useTimeFieldMeridiem()
  const now = useNow(true, CLOCK_TICK_MS)
  const today = new Date(now).setHours(0, 0, 0, 0)
  const repeats = TASK_REPEATS.map((id) => ({ id, label: t(`tasks.form.repeats.${id}`) }))
  const monthDays = MONTH_DAYS.map((day) => ({
    value: String(day),
    label: day === MONTH_DAYS.length ? t('tasks.form.lastDay') : String(day),
  }))
  const { repeat } = schedule
  // Время одним часом - у всех, кроме «вручную» и interval: тот берёт время из окон.
  const timed = repeat !== 'manual' && repeat !== 'interval'

  const handleRepeat = (next: TaskRepeat) => onChange({ ...schedule, repeat: next })
  const handleDays = (days: number[]) => onChange({ ...schedule, days })
  const handleDay = (day: number) => onChange({ ...schedule, day })
  const handleMonthDay = (day: string) => onChange({ ...schedule, monthDay: Number(day) })
  const handleAt = (at: number) => onChange({ ...schedule, at })

  return (
    <>
      <div className={styles.field}>
        <span className={styles.caption} aria-hidden>
          {t('tasks.form.repeat')}
        </span>
        <div className={styles.picker}>
          <Tabs
            label={t('tasks.form.repeat')}
            items={repeats}
            value={repeat}
            onChange={handleRepeat}
          />
        </div>
      </div>
      {repeat === 'interval' && <IntervalFields schedule={schedule} onChange={onChange} />}
      {repeat === 'weekly' && <WeekdayChips days={schedule.days} onChange={handleDays} />}
      {timed && (
        <div className={styles.row}>
          {repeat === 'once' && (
            <DateField
              label={t('tasks.form.date')}
              valueLabel={weekdayDayLabel(schedule.day)}
              value={schedule.day}
              today={today}
              min={today}
              monthLabel={monthYearLabel}
              dayLabel={fullDayLabel}
              weekdayLabels={weekdayNames()}
              previousMonthLabel={t('inbox.dates.previousMonth')}
              nextMonthLabel={t('inbox.dates.nextMonth')}
              onChange={handleDay}
            />
          )}
          {repeat === 'monthly' && (
            <ChoiceField
              label={t('tasks.form.monthDay')}
              value={String(schedule.monthDay)}
              options={monthDays}
              onPick={handleMonthDay}
            />
          )}
          <TimeField
            meridiem={meridiem}
            label={t('tasks.form.at')}
            hourLabel={t('tasks.form.hour')}
            minuteLabel={t('tasks.form.minute')}
            value={schedule.at}
            onChange={handleAt}
          />
        </div>
      )}
      <NextRunNote schedule={schedule} skipAt={skipAt} />
    </>
  )
}
