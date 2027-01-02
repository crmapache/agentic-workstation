import type { HarnessState } from '@shared/harness'
import { HARNESS_FILE } from '@shared/project-harness'
import { useMutation, useQueryClient } from '@tanstack/react-query'

import { useHarnessFoldStore } from '../harness-fold.store'
import { invoke } from '../../../lib/ipc'
import { useOpenFileAction } from '../../../state/open-file.context'
import { QUERY_KEYS } from '../../../state/query-keys'
import { HOOK_FOLD_PREFIX } from './ProjectOnlyCard.constants'

/**
 * Настройка «только проектный харнес» (ADR 0319): ответ - состояние вида целиком, сразу в кэш. Отказ (мышью сейчас водит ИИ) ничего не меняет, и карточка говорит об этом.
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
  const root = state.only?.origin ?? projectPath

  return {
    isBusy: toggle.isPending,
    isRefused: toggle.isError,
    toggle: (isOn: boolean) => toggle.mutate(isOn),
    openFile: openFile
      ? () => void openFile({ path: `${root}/${HARNESS_FILE}`, exact: true })
      : null,
  }
}

/** Раскрыта ли строка скрипта: как оставил человек, IDE помнит это вместе с уровнями вида. */
export const useHookFold = (command: string) => {
  const key = `${HOOK_FOLD_PREFIX}|${command}`
  const expanded = useHarnessFoldStore((store) => store.expanded[key] === true)
  const toggle = useHarnessFoldStore((store) => store.toggle)

  return { expanded, toggle: () => toggle(key) }
}
