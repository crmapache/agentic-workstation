import { ListX, FolderKanban } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { SendDialog } from '../SendDialog/SendDialog'
import type { RouteOf } from '../../../lib/route.types'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import { useTrackerScreen } from './TrackerScreen.hooks'
import { FlowStrips } from './parts/FlowStrips'
import { GroupCards } from './parts/GroupCards'

/**
 * Доска трекера проекта IDE (ADR 0232, 0289): листы и недели - полосами сверху, колонки или дни -
 * разделами вниз, как доска окна, повёрнутая под экран телефона. Новая карточка и колонка в очередь - у IDE, что
 * принимает правку с телефона (ADR 0259); листы, колонки и порядок карточек - за Mac.
 */
export const TrackerScreen = ({ route }: { route: RouteOf<'tracker'> }) => {
  const { t } = useTranslation()
  const screen = useTrackerScreen(route)
  const { board, current } = screen
  const data = board.data

  return (
    <Screen
      title={t('tracker.title')}
      subtitle={
        current && data && data.projects.length > 1
          ? `${screen.project?.name ?? ''} · ${current.project.title}`
          : screen.project?.name
      }
      agentId={screen.agentId}
      bodyRef={screen.bodyRef}
      banner={
        data &&
        current && (
          <FlowStrips
            board={data}
            current={current}
            today={screen.today}
            onPick={screen.handlePick}
          />
        )
      }>
      {!screen.supported && (
        <EmptyState
          icon={ListX}
          title={t('planning.oldIde.title')}
          description={t('planning.oldIde.description')}
        />
      )}
      {screen.supported && !data && !board.isError && (
        <LinkWait agentId={screen.agentId} label={t('tracker.loading')} />
      )}
      {board.isError && !data && (
        <LoadFailed error={board.error} onRetry={() => void board.refetch()} />
      )}
      {data && !current && (
        <EmptyState
          icon={FolderKanban}
          title={t('tracker.empty.title')}
          description={t('tracker.empty.description')}
        />
      )}
      {data &&
        current?.flow.groups.map((group) => (
          <GroupCards
            key={group.id}
            group={group}
            isToday={group.id === screen.todayGroup}
            today={screen.today}
            clock={data.clock}
            onOpen={screen.handleOpen}
            onNew={screen.handleNew}
            onSend={screen.handleSend}
          />
        ))}
      {data && current?.flow.groups.length === 0 && (
        <EmptyState icon={FolderKanban} title={t('tracker.emptyFlow')} />
      )}
      {screen.sending && (
        <SendDialog
          agentId={screen.agentId}
          projectKey={route.projectKey}
          source={{ kind: 'group', groupId: screen.sending }}
          onClose={screen.closeSend}
        />
      )}
    </Screen>
  )
}
