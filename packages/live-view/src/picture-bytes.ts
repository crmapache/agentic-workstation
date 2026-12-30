import type { LivePicture } from './view'

/**
 * Кадр байтами - для провода до телефона и для файла записи: 8 байт заголовка и JPEG. Заголовок -
 * флаги (1 - есть стрелка), запас, номер нажатия (uint16), x и y стрелки долями от 65535.
 */

const HEADER_BYTES = 8
const HAS_POINTER = 1
const FULL = 0xffff

const share = (value: number): number => Math.round(Math.min(Math.max(value, 0), 1) * FULL)

export const packPicture = ({ jpeg, pointer }: LivePicture): Uint8Array => {
  const bytes = new Uint8Array(HEADER_BYTES + (jpeg?.length ?? 0))
  const view = new DataView(bytes.buffer)

  if (pointer) {
    view.setUint8(0, HAS_POINTER)
    view.setUint16(2, pointer.presses & FULL)
    view.setUint16(4, share(pointer.x))
    view.setUint16(6, share(pointer.y))
  }

  if (jpeg) bytes.set(jpeg, HEADER_BYTES)

  return bytes
}

/** Кадр из байтов; короче заголовка - null. */
export const unpackPicture = (bytes: Uint8Array): LivePicture | null => {
  if (bytes.length < HEADER_BYTES) return null

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  return {
    jpeg: bytes.length > HEADER_BYTES ? bytes.subarray(HEADER_BYTES) : null,
    pointer:
      view.getUint8(0) & HAS_POINTER
        ? {
            presses: view.getUint16(2),
            x: view.getUint16(4) / FULL,
            y: view.getUint16(6) / FULL,
          }
        : null,
  }
}
