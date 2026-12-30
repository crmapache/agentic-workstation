import type { Recording, RecordingsUsage } from '@shared/recordings'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { QUERY_KEYS } from './query-keys'

const NO_RECORDINGS: readonly Recording[] = []

/** Записи работы ИИ в проекте (ADR 0311): карточки в лентах его разговоров. */
export const useRecordings = (projectPath: string): readonly Recording[] =>
  useQuery({
    queryKey: QUERY_KEYS.recordings(projectPath),
    queryFn: () => invoke('recordings:list', { projectPath }),
    staleTime: Infinity,
  }).data ?? NO_RECORDINGS

/** Сколько места занимают все записи; настройки спрашивают, когда их открыли. */
export const useRecordingsUsage = (): RecordingsUsage | undefined =>
  useQuery({
    queryKey: QUERY_KEYS.recordingsUsage,
    queryFn: () => invoke('recordings:usage'),
    staleTime: 0,
  }).data

export const useClearRecordings = () => {
  const queryClient = useQueryClient()

  return async () => {
    queryClient.setQueryData(QUERY_KEYS.recordingsUsage, await invoke('recordings:clear'))
  }
}

export const deleteRecording = (id: string) => invoke('recordings:delete', { id })

/** Карта записи; файла больше нет - null. */
export const recordingMap = (id: string) => invoke('recordings:map', { id })

/** Кусок файла записи; его нет - ошибка: проигрыватель встаёт и говорит об этом. */
export const readRecording = async (id: string, from: number, to: number): Promise<Uint8Array> => {
  const bytes = await invoke('recordings:read', { id, from, to })

  if (!bytes) throw new Error('Запись недоступна')

  return bytes
}

/** Подписка, одна на окно: запись появилась, удалена или её файл пропал. */
export const useRecordingsSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('recordings:changed', ({ projectPath, recordings }) => {
    queryClient.setQueryData(QUERY_KEYS.recordings(projectPath), recordings)
  })
}
