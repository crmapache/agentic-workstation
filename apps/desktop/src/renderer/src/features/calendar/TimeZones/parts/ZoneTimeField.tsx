import { useState } from 'react'
import type { MouseEvent, KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { TextField } from '@agentic-workstation/ui/TextField'

import { HALF_DAY_MINUTES } from '../TimeZones.constants'
import type { TimeDraft, ZoneTimeFieldProps } from '../TimeZones.types'
import { fieldTime, typedMinutes } from '../TimeZones.utils'
import { useTimeFieldMeridiem } from '../../../../state/clock.hooks'
import { useClockFormat } from '../../../../state/ide-prefs.queries'

/**
 * Время пояса набором, а не списками часа и минут, как у TimeField: здесь его переписывают из
 * письма и сразу смотрят на соседние строки. Каждое годное набранное уходит наверх; половина дня -
 * кнопкой внутри поля, от неё считается час без AM и PM. Из поля вышли - в нём снова ровное время.
 */
export const ZoneTimeField = ({ label, minutes, onChange }: ZoneTimeFieldProps) => {
  const { t } = useTranslation()
  const format = useClockFormat()
  const meridiem = useTimeFieldMeridiem()
  const [draft, setDraft] = useState<TimeDraft | null>(null)
  const isPm = minutes >= HALF_DAY_MINUTES

  const handleChange = (text: string) => {
    // Половина дня - та, что была до набора: «0» по дороге к «09:30» не должен её сменить.
    const next = { text, isPm: draft?.isPm ?? isPm }
    const typed = typedMinutes(text, format, next.isPm)

    setDraft(next)
    if (typed !== null) onChange(typed)
  }

  // Нажали в поле - выделено целиком, набор заменяет прежнее время. На отпускании: нажатие само
  // ставит курсор и сняло бы выделение, поставленное на фокусе.
  const handleClick = (event: MouseEvent<HTMLInputElement>) => {
    if (draft === null) event.currentTarget.select()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') setDraft(null)
  }

  const handleHalf = () => {
    setDraft(null)
    onChange((minutes + HALF_DAY_MINUTES) % (2 * HALF_DAY_MINUTES))
  }

  return (
    <TextField
      label={label}
      hideLabel
      value={draft?.text ?? fieldTime(minutes, format)}
      onChange={handleChange}
      onFocus={(event) => event.currentTarget.select()}
      onClick={handleClick}
      onBlur={() => setDraft(null)}
      onKeyDown={handleKeyDown}
      trailing={
        meridiem && (
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('calendar.timeZones.half', {
              label,
              half: isPm ? meridiem.pm : meridiem.am,
            })}
            onClick={handleHalf}>
            {isPm ? meridiem.pm : meridiem.am}
          </Button>
        )
      }
    />
  )
}
