import { clsx } from 'clsx'
import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { mondayOf, shiftDate } from '@shared/tracker-days'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { Popover } from '@agentic-workstation/ui/Popover'
import { usePopover } from '@agentic-workstation/ui/Popover.hooks'
import { Tooltip } from '@agentic-workstation/ui/Tooltip'

import styles from '../SubtaskEditor.module.scss'
import type { SubtaskDayProps } from '../SubtaskEditor.types'
import { useDueLabel } from '../../tracker.hooks'
import { dueTone } from '../../tracker.utils'
import { DuePicker } from '../../DuePicker/DuePicker'
import { isoDay } from '../../../../lib/dates.utils'

/**
 * День подзадачи: метка со сроком, а пока его нет - кнопка под рукой. Нового дня чаще всего хватает
 * из трёх ближайших, остальное - тем же выбором, что у срока карточки. Кнопка одна на оба вида:
 * панель держится за неё и не прыгает, когда день появился.
 */
export const SubtaskDay = ({ subtask, today, onChange }: SubtaskDayProps) => {
  const { t } = useTranslation()
  const popover = usePopover()
  const { due, done, waits } = subtask
  const label = useDueLabel(due, today)
  const now = isoDay(today)
  const quick = [
    { key: 'today', label: t('tracker.due.today'), date: now },
    { key: 'tomorrow', label: t('tracker.due.tomorrow'), date: shiftDate(now, 1) },
    {
      key: 'monday',
      label: t('tracker.subtasks.nextMonday'),
      date: shiftDate(mondayOf(now), 7),
    },
  ]
  const hint = t(waits ? 'tracker.subtasks.checkDay' : 'tracker.subtasks.day')

  return (
    <span className={clsx(!due && styles.quiet)}>
      <Tooltip label={hint} placement="top">
        <button
          type="button"
          className={clsx(styles.control, !due && styles.bare)}
          aria-label={due ? `${hint}: ${label}` : hint}
          {...popover.triggerProps}>
          {due ? (
            <Badge tone={dueTone(due, today, done)} variant="soft" icon={CalendarDays}>
              {label}
            </Badge>
          ) : (
            <CalendarDays className={styles.controlIcon} aria-hidden />
          )}
        </button>
      </Tooltip>
      <Popover {...popover.popoverProps} width="content">
        {popover.isOpen && (
          <div className={styles.panel}>
            {!due && (
              <div className={styles.quick}>
                {quick.map((one) => (
                  <Button
                    key={one.key}
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      onChange({ due: { date: one.date, time: null } })
                      popover.close()
                    }}>
                    {one.label}
                  </Button>
                ))}
              </div>
            )}
            <DuePicker
              due={due}
              today={today}
              addLabel={t('tracker.subtasks.pickDate')}
              onChange={(next) => onChange({ due: next })}
            />
          </div>
        )}
      </Popover>
    </span>
  )
}
