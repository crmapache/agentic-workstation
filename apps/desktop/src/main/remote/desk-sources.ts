import type { ComputerRuntime } from '../computer/computer-runtime'
import { readTextFile } from '../fs/text-file'
import { readHead } from '../git/git-head'
import { readHeadFile } from '../git/git-head-file'
import { readPushInfo } from '../git/git-remote'
import type { GitStatusService } from '../git/git-status-service'
import type { SecretsService } from '../secrets/secrets-service'
import type { TaskService } from '../tasks/task-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { CommitPushDesk } from '../git/commit-push/commit-push'
import type { RemoteService } from './remote-service'
import type { DeskPort, GitSources } from './bridge/desk-ports'

/**
 * Изменения git для телефона (ADR 0261): тем же сервисом статуса, что у вида Changes окна. Он
 * ведёт проекты по id вкладки, телефон - по папке: проект ищется среди открытых, закрытый - не
 * читается.
 */
export const gitSources = (
  workspace: WorkspaceService,
  status: GitStatusService,
  commitPush: CommitPushDesk,
): GitSources => {
  const idOf = (rootPath: string) =>
    workspace.getState().projects.find((project) => project.rootPath === rootPath)?.id ?? null

  return {
    changes: async (rootPath) => {
      const id = idOf(rootPath)

      return id ? status.getChanges(id, rootPath) : { kind: 'failed' }
    },
    lineStats: async (rootPath) => {
      const id = idOf(rootPath)

      return id ? status.getLineStats(id, rootPath) : null
    },
    head: (rootPath) => readHead(rootPath),
    pushInfo: (rootPath) => readPushInfo(rootPath),
    headFile: (rootPath, path) => readHeadFile(rootPath, path),
    workingFile: (rootPath, path) => readTextFile(rootPath, path),
    commitPush: (rootPath) => commitPush.run(rootPath),
  }
}

/**
 * Стол IDE для телефона (ADR 0259-0261): задания, хранилище, git и Computer Use встают после Remote
 * Control - ручку заполняет проводка, когда они поднялись, и с этого момента каждая их перемена
 * идёт телефону новым номером или новой капсулой.
 */
export const wireDesk = (
  desk: DeskPort,
  remote: RemoteService,
  parts: {
    tasks: TaskService
    secrets: SecretsService
    git: GitSources
    computer: ComputerRuntime
  },
): void => {
  const { computer } = parts

  desk.sources = {
    tasks: parts.tasks,
    vault: parts.secrets,
    git: parts.git,
    computer: {
      view: () => computer.capsuleView(),
      holding: () => computer.holding,
      control: (action) => computer.control(action),
    },
  }
  parts.secrets.book.onChange(() => remote.vaultChanged())
  computer.onCapsule = () => remote.computerChanged()
  remote.computerChanged()
}
