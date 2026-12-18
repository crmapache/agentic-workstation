import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { heldPaths, guardDiscard } from './discard-guard.store'
import { QUERY_KEYS } from './query-keys'
import type { UpdateActionId } from './updates.types'

/** Состояние обновления приложения. Ведёт его главный процесс. */
export const useUpdateStatus = () =>
  useQuery({
    queryKey: QUERY_KEYS.updateStatus,
    queryFn: () => invoke('updates:getStatus'),
    staleTime: Infinity,
  })

/** Держит кэш в синхроне с главным процессом. Подключается один раз, в корне окна. */
export const useUpdateStatusSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('updates:status', (status) => {
    queryClient.setQueryData(QUERY_KEYS.updateStatus, status)
  })
}

/**
 * Действия с обновлением. Прогресс загрузки и итог приходят событием
 * updates:status, поэтому install ничего в кэш не пишет.
 */
export const useUpdateActions = () => {
  const queryClient = useQueryClient()

  const dismiss = useMutation({
    mutationFn: () => invoke('updates:dismiss'),
    onSuccess: (status) => queryClient.setQueryData(QUERY_KEYS.updateStatus, status),
  })

  // Установка перезапускает IDE: несохранённое пропадёт - сначала вопрос, а согласие
  // заранее разрешает выход, иначе он спросил бы ещё раз посреди установки.
  const install = () =>
    guardDiscard('update', heldPaths(), () => {
      void invoke('editor:allowQuit', { quit: false }).then(() => invoke('updates:install'))
    })

  return {
    /** Кнопка новой версии (updates.utils.ts): повтор после сбоя - та же установка. */
    run: (action: UpdateActionId) =>
      action === 'download' ? void invoke('updates:openReleasePage') : install(),
    dismiss: () => dismiss.mutate(),
  }
}

/**
 * Проверить выпуск сейчас (Check now в Settings → Updates). Новая версия приходит событием
 * updates:status, как от таймера; data - итог для строки под кнопкой, пока раздел открыт.
 */
export const useUpdateCheck = () => useMutation({ mutationFn: () => invoke('updates:check') })
