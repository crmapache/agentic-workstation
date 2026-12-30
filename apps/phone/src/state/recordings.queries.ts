import { useQuery, skipToken, keepPreviousData } from '@tanstack/react-query'

import { fromBase64 } from '@agentic-workstation/remote-protocol/base64'
import type {
  RecordingWire,
  RecordingMapWire,
} from '@agentic-workstation/remote-protocol/live-wire-types'
import { RECORDING_CHUNK_BYTES } from '@agentic-workstation/remote-protocol/live-wire-types'

import { useClient } from '../lib/client'
import type { RemoteClient } from '../remote/remote-client'
import { commandData } from './command-data'
import { queryKeys } from './query-keys'

const NO_RECORDINGS: readonly RecordingWire[] = []

/**
 * Записи работы ИИ в разговоре (ADR 0311). print - их знак из состояния разговора: сменился - список
 * перечитывается; нет знака - записей нет или IDE старше.
 */
export const useRecordings = (
  agentId: string,
  conversationId: string,
  print: string | undefined,
): readonly RecordingWire[] => {
  const client = useClient()

  return (
    useQuery({
      queryKey: queryKeys.recordings(agentId, conversationId, print ?? ''),
      queryFn: print
        ? async () =>
            (await commandData(client, agentId, 'recordings.list', { conversationId })).recordings
        : skipToken,
      placeholderData: keepPreviousData,
    }).data ?? NO_RECORDINGS
  )
}

/** Карта записи; файла у компьютера больше нет - null. */
export const recordingMap = async (
  client: RemoteClient,
  agentId: string,
  id: string,
): Promise<RecordingMapWire | null> =>
  (await commandData(client, agentId, 'recordings.map', { id })).map

/**
 * Кусок файла записи с компьютера: крупный - несколькими просьбами разом, каждая влезает в кадр
 * релея. Файла больше нет - ошибка: проигрыватель встаёт и говорит об этом.
 */
export const readRecording = async (
  client: RemoteClient,
  agentId: string,
  id: string,
  from: number,
  to: number,
): Promise<Uint8Array> => {
  const starts = Array.from(
    { length: Math.ceil((to - from) / RECORDING_CHUNK_BYTES) },
    (_, index) => from + index * RECORDING_CHUNK_BYTES,
  )
  const chunks = await Promise.all(
    starts.map(async (start) => {
      const { data } = await commandData(client, agentId, 'recordings.read', {
        id,
        from: start,
        to: Math.min(start + RECORDING_CHUNK_BYTES, to),
      })
      const bytes = data === null ? null : fromBase64(data)

      if (!bytes) throw new Error('the recording is gone')

      return bytes
    }),
  )
  const whole = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let offset = 0

  for (const chunk of chunks) {
    whole.set(chunk, offset)
    offset += chunk.length
  }

  return whole
}
