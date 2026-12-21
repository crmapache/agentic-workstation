import { RefreshCw, CalendarX2, CalendarCog } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'
import { IconButton } from '@agentic-workstation/ui/IconButton'
import { Notice } from '@agentic-workstation/ui/Notice'

import { dayText } from '../../../lib/days.utils'
import type { RouteOf } from '../../../lib/route.types'
import { useRouter } from '../../../lib/router.store'
import { useDesk } from '../../../state/desk.queries'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { MachinePicker } from '../../../shell/MachinePicker/MachinePicker'
import { Screen } from '../../../shell/Screen/Screen'
import { TabBar } from '../../../shell/TabBar/TabBar'
import { useCalendarScreen } from './CalendarScreen.hooks'
import { syncLineOf } from './CalendarScreen.utils'
import { AllDayRow } from './parts/AllDayRow'
import { DayGrid } from './parts/DayGrid'
import { WeekStrip } from './parts/WeekStrip'

/**
 * Календарь машины - вкладка телефона (ADR 0232): все календари IDE на одной сетке дня, как вид
 * Calendar окна, неделя над ней. Встреча - карточкой отдельным экраном. Sync - тот же, что у окна:
 * IDE читает календари заново, и ИИ-источники тоже. Источники календаря - своим экраном у IDE, что
 * принимает их правку с телефона (ADR 0259). Ответов на приглашения нет.
 */
export const CalendarScreen = ({ route }: { route: RouteOf<'calendar'> }) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const screen = useCalendarScreen(route)
  const { calendar, agentId } = screen
  const data = calendar.data
  const editable = useDesk(agentId) !== null

  return (
    <Screen
      title={dayText(screen.day)}
      subtitle={
        data && screen.sync ? syncLineOf(t, screen.sync, data.clock, screen.now) : screen.machine
      }
      back={false}
      agentId={agentId}
      bodyRef={screen.bodyRef}
      actions={
        <>
          {screen.day !== screen.today && (
            <Button
              size="touch"
              variant="ghost"
              data-align-ignore="кнопка шапки стоит по середине полосы рядом с заголовком в две строки, как кнопки шапки вида (ADR 0228)"
              onClick={() => screen.handlePick(screen.today)}>
              {t('calendar.today')}
            </Button>
          )}
          {screen.supported && (
            <IconButton
              icon={RefreshCw}
              size="touch"
              label={t('calendar.sync')}
              busy={screen.syncing || screen.sync?.reading === true}
              onClick={screen.handleSync}
            />
          )}
          {screen.supported && editable && (
            <IconButton
              icon={CalendarCog}
              size="touch"
              label={t('calendarSources.open')}
              onClick={() => navigate({ name: 'calendarSources', agentId })}
            />
          )}
        </>
      }
      banner={
        <>
          <MachinePicker
            agentId={agentId}
            onPick={(other) => navigate({ name: 'calendar', agentId: other }, { replace: true })}
          />
          {screen.supported && (
            <WeekStrip
              week={screen.week}
              day={screen.day}
              today={screen.today}
              data={data}
              onPick={screen.handlePick}
              onStep={screen.handleStep}
            />
          )}
        </>
      }
      tabs={<TabBar current="calendar" agentId={agentId} />}>
      {!screen.supported && (
        <EmptyState
          icon={CalendarX2}
          title={t('planning.oldIde.title')}
          description={t('planning.oldIde.description')}
        />
      )}
      {screen.supported && !data && !calendar.isError && (
        <LinkWait agentId={agentId} label={t('calendar.loading')} />
      )}
      {calendar.isError && !data && (
        <LoadFailed error={calendar.error} onRetry={() => void calendar.refetch()} />
      )}
      {data?.cut && <Notice tone="warning">{t('calendar.cut')}</Notice>}
      {data && (
        <AllDayRow
          data={data}
          day={screen.day}
          now={screen.now}
          today={screen.today}
          onOpen={screen.handleOpen}
        />
      )}
      {data && (
        <DayGrid
          data={data}
          day={screen.day}
          today={screen.today}
          now={screen.now}
          blocks={screen.blocks}
          gridRef={screen.gridRef}
          onOpen={screen.handleOpen}
        />
      )}
    </Screen>
  )
}
