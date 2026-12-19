import type { ReactElement } from 'react'

import { useRouter } from '../../lib/router.store'
import { AccountsScreen } from '../../features/accounts/AccountsScreen/AccountsScreen'
import { BoardScreen } from '../../features/board/BoardScreen/BoardScreen'
import { CalendarScreen } from '../../features/calendar/CalendarScreen/CalendarScreen'
import { EventScreen } from '../../features/calendar/EventScreen/EventScreen'
import { ConnectorsScreen } from '../../features/connectors/ConnectorsScreen/ConnectorsScreen'
import { ConversationScreen } from '../../features/conversation/ConversationScreen/ConversationScreen'
import { HistoryScreen } from '../../features/history/HistoryScreen/HistoryScreen'
import { MachinesScreen } from '../../features/machines/MachinesScreen/MachinesScreen'
import { NewConversationScreen } from '../../features/new-conversation/NewConversationScreen/NewConversationScreen'
import { NoticeScreen } from '../../features/notices/NoticeScreen/NoticeScreen'
import { NoticesScreen } from '../../features/notices/NoticesScreen/NoticesScreen'
import { PairingScreen } from '../../features/pairing/PairingScreen/PairingScreen'
import { ProjectScreen } from '../../features/project/ProjectScreen/ProjectScreen'
import { QueueScreen } from '../../features/queue/QueueScreen/QueueScreen'
import { RunScreen } from '../../features/run/RunScreen/RunScreen'
import { StepLogScreen } from '../../features/run/StepLogScreen/StepLogScreen'
import { DraftScreen } from '../../features/scenarios/DraftScreen/DraftScreen'
import { ScenarioScreen } from '../../features/scenarios/ScenarioScreen/ScenarioScreen'
import { ScenariosScreen } from '../../features/scenarios/ScenariosScreen/ScenariosScreen'
import { ScheduleScreen } from '../../features/scenarios/ScheduleScreen/ScheduleScreen'
import { SearchScreen } from '../../features/search/SearchScreen/SearchScreen'
import { StartScenarioScreen } from '../../features/start-scenario/StartScenarioScreen/StartScenarioScreen'
import { TasksScreen } from '../../features/tasks/TasksScreen/TasksScreen'
import { CardScreen } from '../../features/tracker/CardScreen/CardScreen'
import { TrackerScreen } from '../../features/tracker/TrackerScreen/TrackerScreen'

/**
 * Экран по адресу. Ключ - сам адрес: другой разговор - новый экран, без остатков прежнего. Тип
 * возврата объявлен: экран из Route без своей ветки не соберётся (TS2366).
 */
export const AppRoutes = (): ReactElement => {
  const route = useRouter((state) => state.route)

  switch (route.name) {
    case 'pair':
      return <PairingScreen />
    case 'project':
      return <ProjectScreen key={route.projectKey} route={route} />
    case 'board':
      return <BoardScreen key={route.agentId} route={route} />
    case 'accounts':
      return <AccountsScreen key={route.agentId} route={route} />
    case 'connectors':
      return <ConnectorsScreen key={route.agentId} route={route} />
    case 'history':
      return <HistoryScreen key={route.projectKey} route={route} />
    case 'search':
      return <SearchScreen key={route.projectKey} route={route} />
    case 'newConversation':
      return <NewConversationScreen route={route} />
    case 'startScenario':
      return <StartScenarioScreen key={route.scenario ?? ''} route={route} />
    case 'scenarios':
      return <ScenariosScreen key={route.projectKey} route={route} />
    case 'scenario':
      return <ScenarioScreen key={`${route.scope}:${route.scenarioId}`} route={route} />
    case 'schedule':
      return <ScheduleScreen key={`${route.scope}:${route.scenarioId}`} route={route} />
    case 'draft':
      return <DraftScreen key={route.projectKey} route={route} />
    case 'conversation':
      return <ConversationScreen key={route.conversationId} route={route} />
    case 'queue':
      return <QueueScreen key={route.queueId} route={route} />
    case 'run':
      return <RunScreen key={route.runId} route={route} />
    case 'stepLog':
      return <StepLogScreen key={`${route.runId}|${route.stepKey}`} route={route} />
    case 'calendar':
      return <CalendarScreen key={route.agentId} route={route} />
    case 'event':
      return <EventScreen key={`${route.day}|${route.eventKey}`} route={route} />
    case 'tasks':
      return <TasksScreen key={route.agentId} route={route} />
    case 'tracker':
      return <TrackerScreen key={route.projectKey} route={route} />
    case 'card':
      return <CardScreen key={route.cardId} route={route} />
    case 'notices':
      return <NoticesScreen key={route.agentId} route={route} />
    case 'notice':
      return <NoticeScreen key={route.itemId} route={route} />
    case 'machines':
    case 'notFound':
      return <MachinesScreen />
  }
}
