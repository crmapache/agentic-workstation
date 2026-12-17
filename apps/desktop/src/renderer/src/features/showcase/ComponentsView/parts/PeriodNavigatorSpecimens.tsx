import { useState } from 'react'
import { PanelLeft, CalendarDays, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { PageHeader } from '@agentic-workstation/ui/PageHeader'
import { PeriodNavigator } from '@agentic-workstation/ui/PeriodNavigator'
import { Tabs } from '@agentic-workstation/ui/Tabs'
import { ToolbarSeparator } from '@agentic-workstation/ui/ToolbarSeparator'

import {
  dateSampleDay,
  DATE_SAMPLE_MIN,
  dateSampleMonth,
  DATE_SAMPLE_TODAY,
  DATE_SAMPLE_WEEKDAYS,
} from '../ComponentsView.constants'
import styles from '../ComponentsView.module.scss'
import type { SamplePeriodModeId } from '../ComponentsView.types'
import { sampleWeekOf, sampleWeekLabel } from '../ComponentsView.utils'
import { Specimen } from '../../Specimen/Specimen'

/**
 * Листание периода (ADR 0218): неделя листается стрелками и календарём, «Today» серая, пока
 * сегодня на экране; у края данных (сутки статистики на сегодня) серая и стрелка вперёд, а сам
 * день - датой: «сегодня» говорит кнопка. Ниже - ряд шапки вида в две части, как у календаря:
 * панель, черта и период слева, накладки и вид справа.
 */
export const PeriodNavigatorSpecimens = () => {
  const { t } = useTranslation('showcase')
  const [week, setWeek] = useState(0)
  const [mode, setMode] = useState<SamplePeriodModeId>('week')
  const picker = {
    today: DATE_SAMPLE_TODAY,
    monthLabel: dateSampleMonth,
    dayLabel: dateSampleDay,
    weekdayLabels: DATE_SAMPLE_WEEKDAYS,
    previousMonthLabel: t('samples.previousMonth'),
    nextMonthLabel: t('samples.nextMonth'),
  }
  const navigator = (
    <PeriodNavigator
      {...picker}
      label={sampleWeekLabel(week)}
      pickLabel={t('samples.pickDay')}
      todayLabel={t('samples.today')}
      previousLabel={t('samples.previousWeek')}
      nextLabel={t('samples.nextWeek')}
      atToday={week === 0}
      onToday={() => setWeek(0)}
      onStep={(step) => setWeek(week + step)}
      onPick={(day) => setWeek(sampleWeekOf(day))}
      value={DATE_SAMPLE_TODAY}
      span={7}
    />
  )

  return (
    <>
      <Specimen label={t('specimens.periodNavigator')} layout="column">
        {navigator}
        <PeriodNavigator
          {...picker}
          label={t('samples.todayValue')}
          pickLabel={t('samples.pickDay')}
          todayLabel={t('samples.today')}
          previousLabel={t('samples.previousDay')}
          nextLabel={t('samples.nextDay')}
          atToday
          hasNext={false}
          onToday={() => undefined}
          onStep={() => undefined}
          onPick={() => undefined}
          value={DATE_SAMPLE_TODAY}
          min={DATE_SAMPLE_MIN}
          max={DATE_SAMPLE_TODAY}
        />
      </Specimen>
      <Specimen label={t('specimens.periodToolbar')} wide layout="column">
        <div className={styles.pageBox}>
          <PageHeader
            icon={CalendarDays}
            title={t('samples.calendarTitle')}
            toolbar={
              <>
                <div className={styles.toolbarPart}>
                  <IconButton icon={PanelLeft} label={t('samples.showPanel')} size="md" />
                  <ToolbarSeparator />
                  {navigator}
                </div>
                <div className={styles.toolbarPart}>
                  <Badge tone="danger" variant="soft" icon={TriangleAlert}>
                    {t('samples.overlap')}
                  </Badge>
                  <Tabs
                    label={t('samples.periodLabel')}
                    items={(['day', 'week', 'month'] as const).map((id) => ({
                      id,
                      label: t(`samples.periodModes.${id}`),
                    }))}
                    value={mode}
                    onChange={setMode}
                  />
                </div>
              </>
            }
          />
          <div className={styles.pageBody}>
            <p className={styles.sampleText}>{t('samples.periodToolbarBody')}</p>
          </div>
        </div>
      </Specimen>
    </>
  )
}
