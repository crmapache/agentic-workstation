import { z } from 'zod'

import { ID, CONVERSATION_ID } from './command-fields'
import { RECORDING_CHUNK_BYTES } from './live-wire-types'

const PLACE = z.int().min(0)

/**
 * Записи работы ИИ с телефона (ADR 0311): лежат у компьютера, телефон читает их кусками, пока
 * смотрит. Удалить запись и выключить их - за столом.
 *
 * - recordings.list - записи разговора: карточки в его ленте.
 * - recordings.map - отрезки записи; файла больше нет - null.
 * - recordings.read - кусок файла, base64; файла нет - null.
 */
export const RECORDING_ARGS = {
  'recordings.list': z.object({ conversationId: CONVERSATION_ID }),
  'recordings.map': z.object({ id: ID }),
  'recordings.read': z
    .object({ id: ID, from: PLACE, to: PLACE })
    .refine(({ from, to }) => to > from && to - from <= RECORDING_CHUNK_BYTES, 'a sane chunk'),
} as const

/** Чтение - раз в несколько сот миллисекунд просмотра, с запасом на перемотку и обложки ленты. */
export const RECORDING_LIMITS: Readonly<Record<keyof typeof RECORDING_ARGS, number>> = {
  'recordings.list': 60,
  'recordings.map': 60,
  'recordings.read': 900,
}
