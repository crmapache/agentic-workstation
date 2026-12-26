import { useTranslation } from 'react-i18next'

import { nextHourDue } from '@shared/scenario-clock'

import { TimeField } from '@agentic-workstation/ui/TimeField'

import { DUE_TICK_MS } from '../ScheduleModal.constants'
import type { HourPickerProps } from '../ScheduleModal.types'
import { countdown, MINUTE_STEP } from '../../scenarios-hours.utils'
import { weekdayClockLabel } from '../../../../lib/dates.utils'
import { useNow } from '../../../../lib/now.hooks'
import { useTimeFieldMeridiem } from '../../../../state/clock.hooks'
import { useClockFormat } from '../../../../state/ide-prefs.queries'

/**
 * Час формы расписания - общим полем времени (часы по формату IDE), минуты по пять: это договор с
 * утром, а не будильник. Рядом - когда это наступит, теми же словами, что у строки расписания.
 */
export const HourPicker = ({ hour, onChange }: HourPickerProps) => {
  const { t } = useTranslation()
  const meridiem = useTimeFieldMeridiem()
  const clockFormat = useClockFormat()
  const now = useNow(true, DUE_TICK_MS)
  // Сказать вслух, а не решить: срок считает главный процесс, час в прошлом - это завтра.
  const due = nextHourDue(hour, now)

  const handleChange = (at: number) => onChange({ ...hour, at })

  return (
    <TimeField
      label={t('scenarios.schedule.form.at')}
      hourLabel={t('scenarios.schedule.form.hour')}
      minuteLabel={t('scenarios.schedule.form.minute')}
      value={hour.at}
      minuteStep={MINUTE_STEP}
      meridiem={meridiem}
      note={t('scenarios.schedule.form.due', {
        when: weekdayClockLabel(due, clockFormat),
        time: countdown(due - now),
      })}
      onChange={handleChange}
    />
  )
}
