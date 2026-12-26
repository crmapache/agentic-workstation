import { PanelLeft, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Button } from '@agentic-workstation/ui/Button'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { PeriodNavigator } from '@agentic-workstation/ui/PeriodNavigator'
import type { PeriodStep } from '@agentic-workstation/ui/PeriodNavigator.types'
import { Tabs } from '@agentic-workstation/ui/Tabs'
import { ToolbarSeparator } from '@agentic-workstation/ui/ToolbarSeparator'

import styles from '../CalendarView.module.scss'
import type { CalendarToolbarProps } from '../CalendarView.types'
import { periodLabel } from '../CalendarView.utils'
import { useCalendarStore } from '../../calendar.store'
import type { CalendarMode } from '../../calendar.types'
import {
  midnightOf,
  startOfDay,
  startOfMonth,
  steppedAnchor,
  nextOverlapAfter,
} from '../../calendar.utils'
import { isoDay, fullDayLabel, weekdayNames, monthYearLabel } from '../../../../lib/dates.utils'

/**
 * Нижний ряд шапки - две части по краям (ADR 0218). Слева «где я»: кнопка панели источников,
 * черта и листание периода («Today», стрелки, период с календарём). Не прочитался календарь - на
 * кнопке панели красная точка, и подпись говорит, сколько их: панель бывает закрыта. Справа «как смотрю»:
 * непросмотренные накладки периода с переходом к следующей и день, неделя или месяц.
 */
export const CalendarToolbar = ({
  period,
  now,
  overlaps,
  upcoming,
  failed,
}: CalendarToolbarProps) => {
  const { t } = useTranslation()
  const mode = useCalendarStore((store) => store.mode)
  const anchor = useCalendarStore((store) => store.anchor)
  const setMode = useCalendarStore((store) => store.setMode)
  const setAnchor = useCalendarStore((store) => store.setAnchor)
  // Панель видна: рядом с сеткой или, в узком виде, поверх неё.
  const sidebarShown = useCalendarStore((store) => (store.narrow ? store.peek : store.sourcesOpen))
  const toggleSources = useCalendarStore((store) => store.toggleSources)
  const panelAction = t(sidebarShown ? 'calendar.sources.hide' : 'calendar.sources.showPanel')
  const today = startOfDay(now)
  const day = anchor === null ? today : midnightOf(anchor)
  // У месяца сетка шире самого месяца: «сегодня» на экране, только если это его месяц.
  const showsToday =
    mode === 'month' ? startOfMonth(now) === period.month : period.from <= now && now < period.to
  const next = nextOverlapAfter(upcoming, period.to)
  const modes = (['day', 'week', 'month'] as const).map((id) => ({
    id,
    label: t(`calendar.modes.${id}`),
  }))

  const handleStep = (step: PeriodStep) => setAnchor(isoDay(steppedAnchor(mode, day, step)))
  const handleMode = (id: CalendarMode) => setMode(id)

  return (
    <>
      <div className={styles.toolbarPart}>
        <IconButton
          icon={PanelLeft}
          label={
            failed > 0
              ? t('calendar.sources.withFailed', { action: panelAction, count: failed })
              : panelAction
          }
          size="md"
          mark={failed > 0 ? 'danger' : undefined}
          active={sidebarShown}
          onClick={toggleSources}
        />
        <ToolbarSeparator />
        <PeriodNavigator
          label={periodLabel(mode, period)}
          pickLabel={t('calendar.navigator.pick')}
          todayLabel={t('calendar.navigator.today')}
          previousLabel={t(`calendar.navigator.previous.${mode}`)}
          nextLabel={t(`calendar.navigator.next.${mode}`)}
          atToday={showsToday}
          onToday={() => setAnchor(null)}
          onStep={handleStep}
          onPick={(picked) => setAnchor(isoDay(picked))}
          value={day}
          today={today}
          monthLabel={monthYearLabel}
          dayLabel={fullDayLabel}
          weekdayLabels={weekdayNames()}
          previousMonthLabel={t('calendar.navigator.previousMonth')}
          nextMonthLabel={t('calendar.navigator.nextMonth')}
        />
      </div>
      <div className={styles.toolbarPart}>
        {overlaps > 0 && (
          <Badge tone="danger" variant="soft" icon={TriangleAlert}>
            {t('calendar.overlaps.inPeriod', { count: overlaps })}
          </Badge>
        )}
        {next !== null && (
          <Button variant="ghost" size="sm" onClick={() => setAnchor(isoDay(next))}>
            {t('calendar.overlaps.next')}
          </Button>
        )}
        <Tabs label={t('calendar.modes.label')} items={modes} value={mode} onChange={handleMode} />
      </div>
    </>
  )
}
