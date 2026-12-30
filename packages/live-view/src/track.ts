import { packPicture, unpackPicture } from './picture-bytes'
import { LIVE_SOURCES } from './view'
import type { LiveCaption, LivePicture } from './view'

/**
 * Файл записи: строки подряд - длина (uint32), время от начала в мс (uint32), вид (1 байт) и тело.
 * Только дописывается: оборвалась IDE - записанное до этого цело. Перемотка - по отрезкам: каждый
 * начинается с подписи и полного кадра, и читать запись можно с любого.
 */

const HEAD_BYTES = 9
const PICTURE = 1
const CAPTION = 2

/** Строка записи: кадр или подпись - что на картинке дальше. */
export type TrackRow = { at: number } & ({ picture: LivePicture } | { caption: LiveCaption })

/** Отрезок: время его начала и место в файле. */
export type TrackSegment = readonly [at: number, offset: number]

/** Что проигрывателю надо знать о записи до первого байта. */
export type TrackMap = { durationMs: number; bytes: number; segments: readonly TrackSegment[] }

export const encodeRow = (row: TrackRow): Uint8Array => {
  const isPicture = 'picture' in row
  const body = isPicture
    ? packPicture(row.picture)
    : new TextEncoder().encode(JSON.stringify(row.caption))
  const bytes = new Uint8Array(HEAD_BYTES + body.length)
  const view = new DataView(bytes.buffer)

  view.setUint32(0, body.length)
  view.setUint32(4, Math.max(0, Math.round(row.at)))
  view.setUint8(8, isPicture ? PICTURE : CAPTION)
  bytes.set(body, HEAD_BYTES)

  return bytes
}

const captionOf = (body: Uint8Array): LiveCaption | null => {
  try {
    const value = JSON.parse(new TextDecoder().decode(body)) as Partial<LiveCaption> | null
    const source = LIVE_SOURCES.find((one) => one === value?.source)

    return source
      ? { source, title: String(value?.title ?? ''), host: String(value?.host ?? '') }
      : null
  } catch {
    return null
  }
}

/** Строки куска файла, начатого с границы строки; недописанный хвост и незнакомое - пропустить. */
export const decodeRows = (bytes: Uint8Array): TrackRow[] => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const rows: TrackRow[] = []

  for (let offset = 0; offset + HEAD_BYTES <= bytes.length;) {
    const end = offset + HEAD_BYTES + view.getUint32(offset)

    if (end > bytes.length) break

    const at = view.getUint32(offset + 4)
    const kind = view.getUint8(offset + 8)
    const body = bytes.subarray(offset + HEAD_BYTES, end)
    const picture = kind === PICTURE ? unpackPicture(body) : null
    const caption = kind === CAPTION ? captionOf(body) : null

    if (picture) rows.push({ at, picture })
    if (caption) rows.push({ at, caption })

    offset = end
  }

  return rows
}

/** Номер отрезка, в котором стоит момент; раньше первого - первый. */
export const segmentAt = (segments: readonly TrackSegment[], at: number): number => {
  const next = segments.findIndex(([start]) => start > at)

  return Math.max(0, (next < 0 ? segments.length : next) - 1)
}

/** Границы отрезка в файле. */
export const segmentRange = ({ segments, bytes }: TrackMap, index: number): [number, number] => [
  segments[index]?.[1] ?? 0,
  segments[index + 1]?.[1] ?? bytes,
]
