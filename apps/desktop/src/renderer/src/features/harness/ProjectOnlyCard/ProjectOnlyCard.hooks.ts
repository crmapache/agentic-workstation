import type { HarnessState } from '@shared/harness'
import { HARNESS_FILE } from '@shared/project-harness'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../../lib/ipc'
import { useOpenFileAction } from '../../../state/open-file.context'
import { QUERY_KEYS } from '../../../state/query-keys'

/**
 * Настройка «только проектный харнес» и подтверждения (ADR 0319): ответ - состояние вида целиком,
 * сразу в кэш. Отказ (мышью сейчас водит ИИ) ничего не меняет, и карточка говорит об этом.
 */
export const useProjectOnly = (state: HarnessState) => {
  const queryClient = useQueryClient()
  const openFile = useOpenFileAction()
  const projectPath = state.projectPath ?? ''
  const onSuccess = (next: HarnessState) =>
    queryClient.setQueryData<HarnessState>(QUERY_KEYS.harness(next.projectPath), next)
  const toggle = useMutation({
    mutationFn: (isOn: boolean) => invoke('harness:setProjectOnly', { projectPath, isOn }),
    onSuccess,
  })
  const file = useMutation({
    mutationFn: (hash: string) => invoke('harness:approveFile', { projectPath, hash }),
    onSuccess,
  })
  const hooks = useMutation({
    mutationFn: (hashes: string[]) => invoke('harness:approveHooks', { projectPath, hashes }),
    onSuccess,
  })
  const root = state.only?.origin ?? projectPath

  return {
    isBusy: toggle.isPending || file.isPending || hooks.isPending,
    isRefused: toggle.isError || file.isError || hooks.isError,
    toggle: (isOn: boolean) => toggle.mutate(isOn),
    approveFile: (hash: string) => file.mutate(hash),
    approveHooks: (hashes: string[]) => hooks.mutate(hashes),
    openFile: openFile
      ? () => void openFile({ path: `${root}/${HARNESS_FILE}`, exact: true })
      : null,
  }
}
