import type { SecretDraft, SecretsView, SecretsOutcome, SecretFolderDraft } from '@shared/secrets'
import type { Project } from '@shared/workspace'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'
import { useActiveProject } from '../../state/workspace.queries'
import type { VaultResult } from './vault.types'
import { groupIds } from './vault.utils'

/**
 * Записи хранилища открытого проекта и общие (ADR 0168). Владелец - главный процесс; ключ -
 * путь проекта, запрос - по id открытой вкладки, как у доски трекера. Значений секретов в
 * ответе нет.
 */
export const useSecrets = (project: Project | null) =>
  useQuery({
    queryKey: QUERY_KEYS.secrets(project?.rootPath ?? ''),
    queryFn: () => invoke('secrets:view', { projectId: project?.id ?? '' }),
    enabled: project !== null,
    staleTime: Infinity,
  })

/** Подписка хранилища, одна на окно: вид каждого открытого проекта - в его ключ кэша. */
export const useSecretsSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('secrets:changed', (view) => {
    queryClient.setQueryData<SecretsView>(QUERY_KEYS.secrets(view.projectPath), view)
  })
}

/**
 * Сохранить, переставить, отметить и удалить запись или папку открытого проекта. Ответ главного процесса - новый вид, он сразу в
 * кэш; отказ - кодом. Исключение на границе (данные не прошли проверку) - «не записано».
 */
export const useVaultActions = () => {
  const project = useActiveProject()
  const queryClient = useQueryClient()

  const settle = (outcome: SecretsOutcome): VaultResult => {
    if (!outcome.ok) return outcome

    queryClient.setQueryData<SecretsView>(
      QUERY_KEYS.secrets(outcome.view.projectPath),
      outcome.view,
    )

    return { ok: true, id: outcome.id }
  }

  const save = useMutation({
    mutationFn: (draft: SecretDraft) =>
      invoke('secrets:save', { projectId: project?.id ?? '', draft }),
  })
  const remove = useMutation({
    mutationFn: (id: string) => invoke('secrets:delete', { projectId: project?.id ?? '', id }),
  })
  const saveFolder = useMutation({
    mutationFn: (folder: SecretFolderDraft) =>
      invoke('secrets:saveFolder', { projectId: project?.id ?? '', folder }),
  })
  const removeFolder = useMutation({
    mutationFn: (id: string) =>
      invoke('secrets:deleteFolder', { projectId: project?.id ?? '', id }),
  })

  const run = async (call: () => Promise<SecretsOutcome>): Promise<VaultResult> => {
    if (!project) return { ok: false, code: 'notFound' }

    try {
      return settle(await call())
    } catch (error) {
      console.warn('[vault] главный процесс отказал исключением:', error)

      return { ok: false, code: 'notWritten' }
    }
  }

  /** Поставить запись перед beforeId в её группе; ответ - порядок группы после переноса. */
  const move = async (id: string, beforeId: string | null): Promise<string[] | null> => {
    const projectId = project?.id ?? ''
    const result = await run(() => invoke('secrets:move', { projectId, id, beforeId }))
    const view = queryClient.getQueryData<SecretsView>(QUERY_KEYS.secrets(project?.rootPath ?? ''))

    return result.ok && view ? groupIds(view.entries, id) : null
  }

  return {
    isBusy: save.isPending || remove.isPending || saveFolder.isPending || removeFolder.isPending,
    save: (draft: SecretDraft) => run(() => save.mutateAsync(draft)),
    remove: (id: string) => run(() => remove.mutateAsync(id)),
    move,
    setFavorite: (id: string, favorite: boolean) =>
      run(() => invoke('secrets:setFavorite', { projectId: project?.id ?? '', id, favorite })),
    saveFolder: (folder: SecretFolderDraft) => run(() => saveFolder.mutateAsync(folder)),
    removeFolder: (id: string) => run(() => removeFolder.mutateAsync(id)),
  }
}
