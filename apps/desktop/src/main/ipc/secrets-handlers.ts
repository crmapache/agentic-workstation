import type { SecretsInvokeContract } from '@shared/ipc/secrets.contract'

import type { SecretsService } from '../secrets/secrets-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import type { InvokeHandlers } from './handle'
import { parseFolderDraft, parseSecretDraft, parseSecretTarget } from './secrets-validate'
import { assertFlag, assertString } from './validate'

type SecretsChannels = keyof SecretsInvokeContract

/**
 * Каналы хранилища секретов (ADR 0168): проверить запрос и позвать сервис. Проект - только
 * открытый в окне: запись чужого проекта окно не откроет, даже зная её id.
 */
export const createSecretsHandlers = (
  workspace: WorkspaceService,
  secrets: SecretsService,
): Pick<InvokeHandlers, SecretsChannels> => {
  const pathOf = (projectId: unknown): string => {
    assertString(projectId, 'projectId')

    const project = workspace.findProject(projectId)

    if (!project) throw new Error(`Проект ${projectId} не открыт`)

    return project.rootPath
  }
  const idOf = (id: unknown): string => {
    assertString(id, 'id')

    return id
  }

  return {
    'secrets:view': ({ projectId }) => secrets.view(pathOf(projectId)),
    'secrets:save': ({ projectId, draft }) =>
      secrets.save(pathOf(projectId), parseSecretDraft(draft)),
    'secrets:delete': ({ projectId, id }) => secrets.remove(pathOf(projectId), idOf(id)),
    'secrets:move': ({ projectId, id, beforeId }) =>
      secrets.move(pathOf(projectId), idOf(id), beforeId === null ? null : idOf(beforeId)),
    'secrets:setFavorite': ({ projectId, id, favorite }) =>
      secrets.setFavorite(pathOf(projectId), idOf(id), assertFlag(favorite, 'favorite')),
    'secrets:saveFolder': ({ projectId, folder }) =>
      secrets.saveFolder(pathOf(projectId), parseFolderDraft(folder)),
    'secrets:deleteFolder': ({ projectId, id }) =>
      secrets.removeFolder(pathOf(projectId), idOf(id)),
    'secrets:reveal': ({ projectId, id, target }) =>
      secrets.reveal(pathOf(projectId), idOf(id), parseSecretTarget(target)),
    'secrets:copy': ({ projectId, id, target }) =>
      secrets.copy(pathOf(projectId), idOf(id), parseSecretTarget(target)),
    'secrets:uses': ({ projectId, id }) => secrets.uses(pathOf(projectId), idOf(id)),
  }
}
