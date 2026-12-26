import { join } from 'node:path'

import type { ProviderId } from '@shared/providers'

import type { InboxService } from '../inbox-service'
import type { CalendarService } from '../../calendar/calendar-service'
import { askProviderOf } from '../../providers/ask-provider'
import type { ScenarioProvider } from '../../providers/scenario-provider'
import type { ServiceAiService } from '../../service-ai/service-ai-service'
import type { TaskService } from '../../tasks/task-service'
import type { TrackerService } from '../../tracker/tracker-service'
import { projectName } from '../../workspace/project-name'
import type { WorkspaceService } from '../../workspace/workspace-service'
import { InboxTidyDesk } from './tidy-desk'

/**
 * Уборка ленты уведомлений (ADR 0290) на службах IDE: спрашивает провайдера служебной работы, а
 * факты берёт у заданий, трекера и календаря - поэтому встаёт после них.
 */
export const wireInboxTidy = (setup: {
  inbox: InboxService
  tasks: Pick<TaskService, 'task' | 'view'>
  tracker: Pick<TrackerService, 'cardRefs'>
  calendar: Pick<CalendarService, 'state'>
  runners: ReadonlyMap<ProviderId, ScenarioProvider>
  serviceAi: ServiceAiService
  workspace: WorkspaceService
  dataDir: string
}): void => {
  const { inbox, tasks, tracker, calendar, workspace } = setup

  inbox.tidy = new InboxTidyDesk({
    items: () => inbox.all(),
    clear: (chosen) => inbox.tidyAway(chosen),
    putBack: (ids, keep) => inbox.putBack(ids, keep),
    changed: () => inbox.announce(),
    ask: askProviderOf(setup.runners),
    choice: () => setup.serviceAi.value,
    cwd: join(setup.dataDir, 'inbox-tidy'),
    place: () => ({
      now: Date.now(),
      projectOf: ({ projectPath }) =>
        projectPath ? { name: projectName(projectPath, workspace), path: projectPath } : null,
      sources: {
        task: (taskId) => tasks.task(taskId),
        runs: () => tasks.view().runs,
        cards: (ids) => tracker.cardRefs(ids),
        calendars: () => calendar.state().sources,
      },
    }),
  })
}
