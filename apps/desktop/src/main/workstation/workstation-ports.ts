import type { CalendarRuntime } from '../calendar/calendar-setup'
import type { ClaudeService } from '../claude/claude-service'
import { panelsPort } from '../remote/panel-ports'
import { scenariosPort } from '../remote/remote-setup'
import type { ScenarioService } from '../scenarios/scenario-service'
import type { TaskService } from '../tasks/task-service'
import type { TrackerRuntime } from '../tracker/tracker-setup'
import type { UpdateService } from '../updates/update-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { PanelRegistry } from '../agents/panel/panel-registry'
import type { HarnessPort, ArtifactsPort, WorkstationPorts } from './workstation-link'

/**
 * Порты самой IDE для её коннектора (ADR 0090): проекты, сценарии, задания, трекер, панели и
 * обновление - теми же публичными методами, что у окна и у телефона Remote Control.
 */
export const workstationPorts = (setup: {
  workspace: WorkspaceService
  scenarios: ScenarioService
  tasks: TaskService
  /** Трекер задач (ADR 0101): поднят раньше портов, вместе со сценариями. */
  tracker: Pick<TrackerRuntime, 'tracker' | 'runs' | 'files'>
  claude: ClaudeService
  panels: PanelRegistry
  /** Календарь звонков (ADR 0114). */
  calendar: CalendarRuntime
  /** Самообновление IDE (ADR 0182). */
  updates: UpdateService
  /** Харнесс провайдеров (ADR 0185). */
  harness: HarnessPort
  /** Артефакты (ADR 0278). */
  artifacts: ArtifactsPort
}): WorkstationPorts => {
  const panels = panelsPort(setup.claude, setup.panels)

  return {
    projects: {
      state: () => setup.workspace.getState(),
      open: (rootPath) => setup.workspace.openProject(rootPath),
    },
    scenarios: scenariosPort(setup.scenarios),
    tasks: setup.tasks,
    tracker: {
      board: (place) => setup.tracker.tracker.board(place),
      apply: (place, op, author) => setup.tracker.tracker.apply(place, op, author),
      comments: (place, cardId) => setup.tracker.tracker.comments(place, cardId),
      stagePaths: (paths) => setup.tracker.files.stagePaths(paths),
      discardStaged: (ids) => setup.tracker.files.discard(ids),
      localPath: (place, fileId) => setup.tracker.files.localPath(place, fileId),
      send: (place, request) => setup.tracker.runs.send(place, request),
      pathsOf: (id) => setup.tracker.tracker.pathsOf(id),
      cardByNumber: (number) => setup.tracker.tracker.cardByNumber(number),
    },
    panels: () => panels.list(),
    calendar: () => ({
      state: () => setup.calendar.service.state(),
      meetingsIn: (from, to) => setup.calendar.service.meetingsIn(from, to),
      meetingOf: (key) => setup.calendar.service.meetingOf(key),
      sync: (withAi) => setup.calendar.sync.syncFromAi(withAi),
    }),
    updates: setup.updates,
    harness: () => setup.harness,
    artifacts: () => setup.artifacts,
  }
}
