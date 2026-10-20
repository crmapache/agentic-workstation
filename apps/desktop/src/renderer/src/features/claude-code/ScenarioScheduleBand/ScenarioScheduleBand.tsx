import { CircleAlert, CalendarClock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@amazing-ide/ui/EmptyState'

import { useNow } from '../clock.hooks'
import { dayLabel } from '../scenarios-forms.utils'
import type { TimetableRow } from '../scenarios-hours.utils'
import { timetableOf } from '../scenarios-hours.utils'
import { useScenarioActions } from '../scenarios.queries'
import { useScenariosStore } from '../scenarios.store'
import { COUNTDOWN_TICK_MS } from './ScenarioScheduleBand.constants'
import styles from './ScenarioScheduleBand.module.scss'
import type { ScenarioScheduleBandProps } from './ScenarioScheduleBand.types'
import { TimetableDay } from './parts/TimetableDay'

/**
 * Полоса расписания хаба (ScheduleBand в ACC) - таймплан, а не список: пропущенные разовые часы
 * сверху (иначе прошедший при закрытой IDE час исчез бы бесследно), дальше дни заголовками и
 * строка на договорённость по ближайшему сроку. Нечитаемый файл - не пустое расписание.
 */
export const ScenarioScheduleBand = ({ project, view }: ScenarioScheduleBandProps) => {
  const { t } = useTranslation()
  const actions = useScenarioActions(project)
  const updateHub = useScenariosStore((store) => store.updateHub)
  // Жёлоб говорит, сколько ждать, - и стареет, как часы.
  const now = useNow(view.schedules.length > 0, COUNTDOWN_TICK_MS)
  const table = timetableOf(view.schedules, view.scenarios, now)

  const handleEdit = ({ schedule, scenario }: TimetableRow) => {
    if (!scenario) return

    // Правка открывается своими ответами: они принадлежат записи, пустая форма стёрла бы их.
    updateHub(project.rootPath, () => ({
      over: {
        kind: 'when',
        scenario,
        scheduleId: schedule.id,
        hour: { at: schedule.at, repeat: schedule.repeat, weekday: schedule.weekday },
        values: schedule.inputs,
      },
    }))
  }

  const handleRemove = ({ schedule, scenario }: TimetableRow) =>
    updateHub(project.rootPath, () => ({
      over: {
        kind: 'confirm',
        what: {
          kind: 'deleteHour',
          scheduleId: schedule.id,
          name: scenario?.name ?? t('claudeCode.scenarios.schedule.orphan'),
        },
      },
    }))

  // Пропущенное не наверстывается само - только рукой, ответами своего часа. Разовый час,
  // запущенный так, своё отслужил: оставленный, он звал бы нажать ещё раз.
  const handleRunNow = async ({ schedule, missed }: TimetableRow) => {
    const started = await actions.start(schedule.scenarioId, schedule.scope, schedule.inputs)

    if (started && missed && schedule.repeat === 'once') void actions.unschedule(schedule.id)
  }

  const handleRunNowClick = (row: TimetableRow) => void handleRunNow(row)

  if (view.schedulesUnread)
    return (
      <div className={styles.band}>
        <EmptyState
          icon={CircleAlert}
          title={t('claudeCode.scenarios.schedule.unreadTitle')}
          description={t('claudeCode.scenarios.schedule.unreadNote')}
        />
      </div>
    )

  if (table.count === 0)
    return (
      <div className={styles.band}>
        <EmptyState
          icon={CalendarClock}
          title={t('claudeCode.scenarios.schedule.emptyTitle')}
          description={t('claudeCode.scenarios.schedule.emptyNote')}
        />
      </div>
    )

  const rowActions = { onEdit: handleEdit, onRemove: handleRemove, onRunNow: handleRunNowClick }

  return (
    <div className={styles.band}>
      {table.missed.length > 0 && <TimetableDay rows={table.missed} now={now} {...rowActions} />}
      {table.days.map((day) => (
        <TimetableDay
          key={day.key}
          title={
            day.awayInDays === 0
              ? t('claudeCode.scenarios.schedule.today')
              : day.awayInDays === 1
                ? t('claudeCode.scenarios.schedule.tomorrow')
                : dayLabel(day.at)
          }
          note={day.awayInDays <= 1 ? dayLabel(day.at) : undefined}
          rows={day.rows}
          now={now}
          {...rowActions}
        />
      ))}
      <p className={styles.footnote}>{t('claudeCode.scenarios.schedule.needsIde')}</p>
    </div>
  )
}
