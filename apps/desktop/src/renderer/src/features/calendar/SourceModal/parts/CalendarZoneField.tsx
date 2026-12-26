import { useTranslation } from 'react-i18next'

import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'
import { SelectField } from '@agentic-workstation/ui/SelectField'

import styles from '../SourceModal.module.scss'
import type { CalendarZoneFieldProps } from '../SourceModal.types'
import { zoneCity } from '../../../../lib/time-zones.utils'
import { CalendarZoneMenu } from './CalendarZoneMenu'

/**
 * В каком поясе календарь показывает время (ADR 0293). Обычно это видно на странице; а не видно - ИИ
 * берёт прошлый пояс, и поле говорит, какой он. Ошибся - пояс задают здесь.
 */
export const CalendarZoneField = ({ form, onChange, readIn }: CalendarZoneFieldProps) => {
  const { t } = useTranslation()
  const popover = usePopover()

  const handlePick = (timeZone: string) => {
    popover.close()
    onChange({ timeZone })
  }

  return (
    <div className={styles.field}>
      <SelectField
        {...popover.triggerProps}
        label={t('calendar.form.zone')}
        value={form.timeZone ? zoneCity(form.timeZone) : t('calendar.form.zoneAuto')}
      />
      <Popover {...popover.popoverProps} width="field">
        {popover.isOpen && <CalendarZoneMenu value={form.timeZone} onPick={handlePick} />}
      </Popover>
      {!form.timeZone && (
        <span className={styles.note}>
          {readIn
            ? t('calendar.form.zoneReadIn', { city: zoneCity(readIn) })
            : t('calendar.form.zoneNote')}
        </span>
      )}
    </div>
  )
}
