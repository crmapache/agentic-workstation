import { useTranslation } from 'react-i18next'

import { ToggleChip } from '@agentic-workstation/ui/ToggleChip'

import styles from '../TaskModal.module.scss'
import type { WeekdayChipsProps } from '../TaskModal.types'
import { WEEKDAYS } from '../../tasks.constants'
import { weekdayNames } from '../../../../lib/dates.utils'

/**
 * Дни недели ритма чипами с понедельника - у weekly и interval одни и те же: вернулся с одного
 * ритма на другой - дни на месте. Ни одного не нажато - каждый день, как считают часы.
 */
export const WeekdayChips = ({ days, onChange }: WeekdayChipsProps) => {
  const { t } = useTranslation()
  const names = weekdayNames()

  const handleDay = (day: number) => (pressed: boolean) =>
    onChange(pressed ? [...days, day].sort() : days.filter((one) => one !== day))

  return (
    <div className={styles.field}>
      <span className={styles.caption}>{t('tasks.form.days')}</span>
      <div className={styles.days}>
        {WEEKDAYS.map((day) => (
          <ToggleChip
            key={day}
            label={names[day - 1] ?? ''}
            pressed={days.includes(day)}
            onChange={handleDay(day)}
          />
        ))}
      </div>
    </div>
  )
}
