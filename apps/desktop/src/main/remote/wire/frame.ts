/**
 * Конверт релея: 42 байта открытого заголовка и тело, которое между IDE и телефоном
 * никто не читает. Формат общий с релеем и телефонным клиентом amazing-claude-code
 * (`relay/src/wire/frame.ts`, `webview/src/core/frame.ts`) и обязан совпадать байт в
 * байт: телефон, который раздаёт релей, говорит именно им.
 */

export const HEADER_BYTES = 42

export const WIRE_VERSION = 1

/** Конверт между спаренными сторонами: тело для релея - просто байты. */
export const FRAME_SEALED = 0x01

/** Слово самого релея, и только одно: «был обрыв, переспроси». Никогда не содержимое. */
export const FRAME_CONTROL = 0x02

/** «Разбуди устройство»: релей отдаёт кадр целиком службе пушей. */
export const FRAME_PUSH = 0x03

export const ADDRESS_BYTES = 16

const KNOWN_TYPES = new Set([FRAME_SEALED, FRAME_CONTROL, FRAME_PUSH])

export type Envelope = {
  version: number
  type: number
  to: Buffer
  from: Buffer
  counter: bigint
  body: Buffer
}

/** Кадр не читается: короче заголовка, больше потолка, чужая версия или вид. */
export class FrameError extends Error {}

export const buildFrame = (
  type: number,
  to: Uint8Array,
  from: Uint8Array,
  counter: bigint,
  body: Uint8Array,
): Buffer => {
  if (to.length !== ADDRESS_BYTES || from.length !== ADDRESS_BYTES) {
    throw new FrameError('an address is exactly 16 bytes')
  }

  const frame = Buffer.alloc(HEADER_BYTES + body.length)

  frame.writeUInt8(WIRE_VERSION, 0)
  frame.writeUInt8(type, 1)
  frame.set(to, 2)
  frame.set(from, 18)
  frame.writeBigUInt64BE(BigInt.asUintN(64, counter), 34)
  frame.set(body, HEADER_BYTES)

  return frame
}

/** Разобрать кадр. maxBytes - потолок: больше не держим, кто бы ни прислал. */
export const parseFrame = (raw: Uint8Array, maxBytes: number): Envelope => {
  if (raw.length < HEADER_BYTES) throw new FrameError('frame shorter than its header')
  if (raw.length > maxBytes) throw new FrameError('frame over the size limit')

  const bytes = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)
  const version = bytes.readUInt8(0)

  if (version !== WIRE_VERSION) throw new FrameError(`unknown wire version ${version}`)

  const type = bytes.readUInt8(1)

  if (!KNOWN_TYPES.has(type)) throw new FrameError(`unknown frame type ${type}`)

  return {
    version,
    type,
    to: Buffer.from(bytes.subarray(2, 18)),
    from: Buffer.from(bytes.subarray(18, 34)),
    counter: bytes.readBigUInt64BE(34),
    body: Buffer.from(bytes.subarray(HEADER_BYTES)),
  }
}

/**
 * Один заголовок - то, что покрывает тег печати. Адреса и вид кадра под тегом: релей не
 * переадресует кадр другому устройству и не перевесит на него ярлык «пуш».
 */
export const headerOf = (type: number, to: Uint8Array, from: Uint8Array, counter: bigint) =>
  buildFrame(type, to, from, counter, new Uint8Array(0))

/** Адрес в URL и в списках: 16 байт как 22 символа base64url. */
export const encodeAddress = (address: Uint8Array): string =>
  Buffer.from(address).toString('base64url')

export const decodeAddress = (text: string): Buffer => {
  if (!/^[A-Za-z0-9_-]{22}$/.test(text)) throw new FrameError('an address is not base64url')

  const bytes = Buffer.from(text, 'base64url')

  if (bytes.length !== ADDRESS_BYTES) throw new FrameError('an address is exactly 16 bytes')

  return bytes
}

/** Первые четыре байта адреса - для строки журнала, никогда не весь адрес и не тело. */
export const addressHint = (address: Uint8Array): string =>
  Buffer.from(address.subarray(0, 4)).toString('hex')
