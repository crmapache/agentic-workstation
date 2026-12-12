import { useEffect } from 'react'

import type { HarnessState, HarnessLanguage } from '@shared/harness'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../../lib/ipc'
import { useIpcEvent } from '../../lib/ipc.hooks'
import { QUERY_KEYS } from '../../state/query-keys'

/**
 * Харнесс проекта (ADR 0185): элементы всех провайдеров с карточками и ход Sync. Владелец -
 * главный процесс; ключ - путь проекта (null - без проекта). Скан свежий на каждое открытие
 * вида и возврат в окно: харнесс правят и вне IDE.
 */
export const useHarness = (projectPath: string | null, shown: boolean) =>
  useQuery({
    queryKey: QUERY_KEYS.harness(projectPath),
    queryFn: () => invoke('harness:state', { projectPath }),
    refetchOnWindowFocus: shown ? 'always' : false,
  })

/** Подписка харнесса, одна на окно: скан после правки на диске и ход Sync - в ключ проекта. */
export const useHarnessSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('harness:changed', (state) => {
    queryClient.setQueryData<HarnessState>(QUERY_KEYS.harness(state.projectPath), state)
  })
}

/**
 * Пока вид на экране, главный процесс следит за папками харнесса проекта, а показ вида - свежий
 * скан. Спрятанный вид остаётся смонтированным (ViewStack), поэтому решает видимость, а не
 * монтирование: ушли на другой вид - слежение кончилось.
 */
export const useHarnessWatch = (projectPath: string | null, shown: boolean) => {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!shown) return

    void invoke('harness:watch', { projectPath, watching: true })
    void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.harness(projectPath) })

    return () => void invoke('harness:watch', { projectPath, watching: false })
  }, [projectPath, shown, queryClient])
}

/** Sync, его остановка и язык карточек: ответ - состояние целиком, сразу в кэш. */
export const useHarnessActions = (projectPath: string | null) => {
  const queryClient = useQueryClient()
  const put = (state: HarnessState) =>
    queryClient.setQueryData<HarnessState>(QUERY_KEYS.harness(state.projectPath), state)
  const sync = useMutation({
    mutationFn: () => invoke('harness:sync', { projectPath }),
    onSuccess: put,
  })
  const cancel = useMutation({
    mutationFn: () => invoke('harness:cancel', { projectPath }),
    onSuccess: put,
  })
  const language = useMutation({
    mutationFn: (value: HarnessLanguage) =>
      invoke('harness:setLanguage', { projectPath, language: value }),
    onSuccess: put,
  })

  return {
    sync: () => sync.mutate(),
    cancel: () => cancel.mutate(),
    setLanguage: (value: HarnessLanguage) => language.mutate(value),
    starting: sync.isPending,
  }
}
