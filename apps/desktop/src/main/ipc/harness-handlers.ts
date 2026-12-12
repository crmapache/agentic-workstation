import { isHarnessLanguage } from '@shared/harness'
import type { HarnessInvokeContract } from '@shared/ipc/harness.contract'

import type { HarnessService } from '../harness/harness-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { InvokeHandlers } from './handle'

type HarnessChannels = keyof HarnessInvokeContract

/**
 * Проект из окна: только открытый в IDE (его путь знает workspace) или null - без проекта.
 * Чужой путь - отказ: скан читает папку, которую окно назвало.
 */
const projectOf = (workspace: WorkspaceService, value: unknown): string | null => {
  if (value === null) return null

  const known = workspace.getState().projects.some((project) => project.rootPath === value)

  if (typeof value !== 'string' || !known) throw new Error('Проект не открыт в IDE')

  return value
}

/** Каналы вида Harness (ADR 0185): проверить проект и язык, позвать службу. */
export const createHarnessHandlers = (
  workspace: WorkspaceService,
  harness: HarnessService,
): Pick<InvokeHandlers, HarnessChannels> => ({
  'harness:state': ({ projectPath }) => harness.state(projectOf(workspace, projectPath)),
  'harness:watch': ({ projectPath, watching }) =>
    harness.watch(watching === true ? projectOf(workspace, projectPath) : undefined),
  'harness:sync': ({ projectPath }) => harness.sync(projectOf(workspace, projectPath)),
  'harness:cancel': ({ projectPath }) => harness.cancel(projectOf(workspace, projectPath)),
  'harness:setLanguage': ({ projectPath, language }) => {
    if (!isHarnessLanguage(language)) throw new Error('Язык карточек не тот')

    return harness.setLanguage(projectOf(workspace, projectPath), language)
  },
})
