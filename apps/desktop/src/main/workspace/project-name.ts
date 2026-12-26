import { basename } from 'node:path'

import type { WorkspaceService } from './workspace-service'

/** Имя проекта уведомления, как во вкладке; закрытый - по папке, ничьё - пусто (ADR 0238). */
export const projectName = (
  rootPath: string,
  workspace: Pick<WorkspaceService, 'getState'>,
): string =>
  rootPath
    ? (workspace.getState().projects.find((project) => project.rootPath === rootPath)?.name ??
      basename(rootPath))
    : ''
