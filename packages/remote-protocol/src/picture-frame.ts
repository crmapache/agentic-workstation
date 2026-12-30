/**
 * Кадр живой картинки (ADR 0310) - двоичным телом внутри SEALED-кадра, рядом со звуком звонка
 * (audio-frame.ts) и JSON: тело узнаётся по первому байту. Релей тел не читает.
 *
 * Заголовок - 8 байт: вид (1), запас (3), номер кадра (uint32), дальше кадр, как его пакует
 * packages/live-view (picture-bytes): протокол внутрь не смотрит.
 */

export const LIVE_PICTURE = 0x04

const HEADER_BYTES = 8

/** Кадр тяжелее IDE не шлёт: на мобильной сети он ехал бы дольше, чем на него смотрят. */
export const MAX_PICTURE_BYTES = 160 * 1024

export type PictureFrame = {
  /** Номер кадра у этого телефона: им он отвечает «показал» (live seen). */
  n: number
  picture: Uint8Array
}

/** Кадр картинки ли это: по первому байту, без разбора. */
export const isPictureBody = (bytes: Uint8Array): boolean =>
  bytes.length >= HEADER_BYTES && bytes[0] === LIVE_PICTURE

export const encodePictureFrame = ({ n, picture }: PictureFrame): Uint8Array => {
  const body = new Uint8Array(HEADER_BYTES + picture.length)

  body[0] = LIVE_PICTURE
  new DataView(body.buffer).setUint32(4, n >>> 0)
  body.set(picture, HEADER_BYTES)

  return body
}

/** Кадр из тела; чужое - null. */
export const decodePictureFrame = (bytes: Uint8Array): PictureFrame | null =>
  isPictureBody(bytes)
    ? {
        n: new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4),
        picture: bytes.subarray(HEADER_BYTES),
      }
    : null
