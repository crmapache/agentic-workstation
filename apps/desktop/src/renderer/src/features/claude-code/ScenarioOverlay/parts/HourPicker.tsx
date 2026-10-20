import { useTranslation } from 'react-i18next'

import { DropdownButton } from '@amazing-ide/ui/DropdownButton'
import { Menu } from '@amazing-ide/ui/Menu'
import { MenuItem } from '@amazing-ide/ui/MenuItem'
import { Popover } from '@amazing-ide/ui/Popover'
import { usePopover } from '@amazing-ide/ui/Popover.hooks'

import { DUE_TICK_MS, TIME_SEPARATOR } from '../ScenarioOverlay.constants'
import styles from '../ScenarioOverlay.module.scss'
import type { HourPickerProps } from '../ScenarioOverlay.types'
import { useNow } from '../../clock.hooks'
import { hourOf, minuteOf, withHour, withMinute } from '../../scenarios-forms.utils'
import { pad2, HOURS, MINUTES, nextDue, countdown, whenLabel } from '../../scenarios-hours.utils'

/**
 * Час формы - двумя меню панели, а не полем type="time": встроенный браузер рисует его своей
 * системной панелью, чужой посреди тёмной формы. Минуты по пять: это договор с утром, а не
 * будильник. Рядом - когда это наступит, теми же словами, что у строки расписания.
 */
export const HourPicker = ({ hour, onChange }: HourPickerProps) => {
  const { t } = useTranslation()
  const hours = usePopover()
  const minutes = usePopover()
  const now = useNow(true, DUE_TICK_MS)
  // Сказать вслух, а не решить: срок считает главный процесс, час в прошлом - это завтра.
  const due = nextDue(hour, now)
  const hourLabel = t('claudeCode.scenarios.forms.when.hour')
  const minuteLabel = t('claudeCode.scenarios.forms.when.minute')

  return (
    <div className={styles.field}>
      <span className={styles.fieldCaption}>{t('claudeCode.scenarios.forms.when.at')}</span>
      <div className={styles.timeRow}>
        <span className={styles.timeBox}>
          <DropdownButton
            {...hours.triggerProps}
            label={pad2(hourOf(hour.at))}
            menuLabel={hourLabel}
          />
        </span>
        <span className={styles.timeColon} aria-hidden>
          {TIME_SEPARATOR}
        </span>
        <span className={styles.timeBox}>
          <DropdownButton
            {...minutes.triggerProps}
            label={pad2(minuteOf(hour.at))}
            menuLabel={minuteLabel}
          />
        </span>
        <span className={styles.due}>
          {t('claudeCode.scenarios.forms.when.due', {
            when: whenLabel(due),
            time: countdown(due - now),
          })}
        </span>
      </div>

      <Popover {...hours.popoverProps}>
        {hours.isOpen && (
          <Menu label={hourLabel} autoFocus>
            {HOURS.map((value) => (
              <MenuItem
                key={value}
                label={pad2(value)}
                selection="single"
                checked={value === hourOf(hour.at)}
                onSelect={() => onChange({ ...hour, at: withHour(hour.at, value) })}
              />
            ))}
          </Menu>
        )}
      </Popover>
      <Popover {...minutes.popoverProps}>
        {minutes.isOpen && (
          <Menu label={minuteLabel} autoFocus>
            {MINUTES.map((value) => (
              <MenuItem
                key={value}
                label={pad2(value)}
                selection="single"
                checked={value === minuteOf(hour.at)}
                onSelect={() => onChange({ ...hour, at: withMinute(hour.at, value) })}
              />
            ))}
          </Menu>
        )}
      </Popover>
    </div>
  )
}
