import { X, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { TASK_STEPS, WINDOWS_MAX } from '@shared/tasks'
import type { TaskWindow } from '@shared/tasks'

import { Button } from '@agentic-workstation/ui/Button'
import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { TimeField } from '@agentic-workstation/ui/TimeField'

import styles from '../TaskModal.module.scss'
import type { IntervalFieldsProps } from '../TaskModal.types'
import { nextWindow } from '../../tasks.utils'
import { useTimeFieldMeridiem } from '../../../../state/clock.hooks'
import { WeekdayChips } from './WeekdayChips'

/**
 * Ритм interval (ADR 0219): шаг из списка, дни недели и окна времени строками «с - до» с
 * крестиком. Окон нет - весь день от полуночи; конец раньше начала - окно через полночь, и подпись
 * поля конца говорит «next day» (не строкой справа: крестики окон стоят одной колонкой).
 */
export const IntervalFields = ({ schedule, onChange }: IntervalFieldsProps) => {
  const { t } = useTranslation()
  const meridiem = useTimeFieldMeridiem()
  const { windows } = schedule
  const steps = TASK_STEPS.map((minutes) => ({
    value: String(minutes),
    label:
      minutes % 60 === 0
        ? t('tasks.form.steps.hours', { count: minutes / 60 })
        : t('tasks.form.steps.minutes', { count: minutes }),
  }))
  const time = { hourLabel: t('tasks.form.hour'), minuteLabel: t('tasks.form.minute') }

  const handleStep = (every: string) => onChange({ ...schedule, every: Number(every) })
  const handleDays = (days: number[]) => onChange({ ...schedule, days })
  const handleWindow = (index: number) => (patch: Partial<TaskWindow>) =>
    onChange({
      ...schedule,
      windows: windows.map((window, at) => (at === index ? { ...window, ...patch } : window)),
    })
  const handleRemove = (index: number) => () =>
    onChange({ ...schedule, windows: windows.filter((_, at) => at !== index) })
  const handleAdd = () => onChange({ ...schedule, windows: [...windows, nextWindow(windows)] })

  return (
    <>
      <div className={styles.row}>
        <ChoiceField
          label={t('tasks.form.every')}
          value={String(schedule.every)}
          options={steps}
          onPick={handleStep}
        />
      </div>
      <WeekdayChips days={schedule.days} onChange={handleDays} />
      <div className={styles.field}>
        <span className={styles.caption}>{t('tasks.form.hours')}</span>
        <div className={styles.windows}>
          {windows.length === 0 && <span className={styles.allDay}>{t('tasks.form.allDay')}</span>}
          {windows.map((window, index) => (
            // Ключ - место: у окна нет имени, а поля управляемые - строка показывает своё окно.
            <div key={index} className={styles.row}>
              <TimeField
                {...time}
                meridiem={meridiem}
                label={t('tasks.form.from')}
                value={window.from}
                onChange={(from) => handleWindow(index)({ from })}
              />
              <TimeField
                {...time}
                meridiem={meridiem}
                label={window.to < window.from ? t('tasks.form.toNextDay') : t('tasks.form.to')}
                value={window.to}
                onChange={(to) => handleWindow(index)({ to })}
              />
              <IconButton
                icon={X}
                size="md"
                label={t('tasks.form.removeHours', { index: index + 1 })}
                onClick={handleRemove(index)}
              />
            </div>
          ))}
          {windows.length < WINDOWS_MAX && (
            <div className={styles.picker}>
              <Button variant="dashed" size="sm" icon={Plus} onClick={handleAdd}>
                {t('tasks.form.addHours')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
