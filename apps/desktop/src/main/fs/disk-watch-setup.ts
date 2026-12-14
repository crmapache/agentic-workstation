import { GitStatusService } from '../git/git-status-service'
import type { LocalHistory } from '../history/local-history'
import { broadcast } from '../ipc/broadcast'
import type { WorkspaceService } from '../workspace/workspace-service'
import { OutsideWatchers } from './outside-watchers'
import { ProjectWatchers } from './project-watchers'

/**
 * Слежение за диском открытых проектов: окну - что перечитать в дереве и в редакторе и что .git
 * поменялся (ветка), статусу git, списку изменений и счёту строк - повод перечитаться и разослать
 * себя, если стали другими; истории - что сверить. watchProjects - сказать ему, какие проекты
 * открыты сейчас; dispose - снять слежение на выходе.
 */
export const startDiskWatch = (setup: { workspace: WorkspaceService; history: LocalHistory }) => {
  const { workspace, history } = setup
  const rootOf = (projectId: string) =>
    workspace.getState().projects.find((project) => project.id === projectId)?.rootPath
  const gitStatus = new GitStatusService({
    status: (projectId, status) => broadcast('git:status', { projectId, status }),
    changes: (projectId, changes) => broadcast('git:changes', { projectId, changes }),
    lines: (projectId, stats) => broadcast('git:lineStats', { projectId, stats }),
  })
  const watchers = new ProjectWatchers((projectId, { directories, renamed, paths, git }) => {
    if (paths === null || paths.length > 0 || git) {
      broadcast('fs:changed', { projectId, directories, renamed, files: paths, git })
    }

    gitStatus.changed(projectId, { git, paths })

    const root = rootOf(projectId)

    if (root && (paths === null || paths.length > 0)) history.diskChanged(root, paths)
  })
  // Файлы вне проекта, открытые вкладками, - тем же событием проекта вкладки: редактор
  // узнаёт их по абсолютному пути.
  const outsideWatchers = new OutsideWatchers((projectId, files) =>
    broadcast('fs:changed', { projectId, directories: [], renamed: [], files, git: false }),
  )

  return {
    gitStatus,
    outsideWatchers,
    watchProjects: () => {
      for (const projectId of watchers.sync(workspace.getState().projects)) {
        gitStatus.forget(projectId)
      }

      history.projectsChanged(workspace.getState().projects.map((project) => project.rootPath))
    },
    dispose: () => {
      watchers.dispose()
      outsideWatchers.dispose()
    },
  }
}
