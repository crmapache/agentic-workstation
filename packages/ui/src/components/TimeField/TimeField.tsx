import {
  HOURS,
  HALVES,
  DIAL_HOURS,
  TIME_SEPARATOR,
  DEFAULT_MINUTE_STEP,
} from './TimeField.constants'
import styles from './TimeField.module.scss'
import type { TimeFieldProps } from './TimeField.types'
import {
  pad2,
  dayHour,
  clampDay,
  dialHour,
  withHour,
  minutesOf,
  withMinute,
} from './TimeField.utils'
import { TimeMenu } from './parts/TimeMenu'

/**
 * Время формы - часом и минутами в узких SelectField со списками, а не полем type="time":
 * браузер рисует его своей системной панелью, чужой посреди тёмной формы. С meridiem - по
 * 12-часовому циферблату и с выбором AM/PM, как часы человека. minutesOnly - только минуты часа
 * («каждый час в :15»); note - когда это наступит, справа от полей.
 */
export const TimeField = ({
  label,
  hourLabel,
  minuteLabel,
  value,
  onChange,
  minuteStep = DEFAULT_MINUTE_STEP,
  minutesOnly = false,
  note,
  meridiem,
}: TimeFieldProps) => {
  const safe = clampDay(value)
  const hour = Math.floor(safe / 60)
  const minute = safe % 60
  const isPm = hour >= 12
  const halfLabel = (half: number) => (half === 1 ? meridiem?.pm : meridiem?.am) ?? ''

  const handleHour = (picked: number) =>
    onChange(withHour(safe, meridiem ? dayHour(picked, isPm) : picked))
  const handleMinute = (picked: number) => onChange(withMinute(safe, picked))
  const handleHalf = (half: number) => onChange(withHour(safe, dayHour(dialHour(hour), half === 1)))

  return (
    <div className={styles.timeField}>
      {/* Подпись одна на все поля; у каждого поля своё имя для скринридера - час и минуты. */}
      <span className={styles.label} aria-hidden>
        {label}
      </span>
      <div className={styles.row}>
        {!minutesOnly && (
          <>
            <TimeMenu
              label={hourLabel}
              options={meridiem ? DIAL_HOURS : HOURS}
              checked={meridiem ? dialHour(hour) : hour}
              value={meridiem ? String(dialHour(hour)) : pad2(hour)}
              optionLabel={meridiem ? String : pad2}
              onSelect={handleHour}
            />
            <span className={styles.colon} aria-hidden>
              {TIME_SEPARATOR}
            </span>
          </>
        )}
        <TimeMenu
          label={minuteLabel}
          options={minutesOf(minuteStep, minute)}
          checked={minute}
          value={minutesOnly ? `${TIME_SEPARATOR}${pad2(minute)}` : pad2(minute)}
          optionLabel={pad2}
          onSelect={handleMinute}
        />
        {meridiem && !minutesOnly && (
          <TimeMenu
            label={meridiem.label}
            options={HALVES}
            checked={isPm ? 1 : 0}
            value={halfLabel(isPm ? 1 : 0)}
            optionLabel={halfLabel}
            onSelect={handleHalf}
          />
        )}
        {note && <span className={styles.note}>{note}</span>}
      </div>
    </div>
  )
}
