/**
 * Размер картинки из её же байтов: место под неё на странице известно сразу, и текст под картинкой не
 * прыгает, пока она грузится. nativeImage понимает только PNG и JPEG, а сюда приходят и WebP, и SVG.
 */
export type ImageSize = { width: number; height: number }

const png = (bytes: Buffer): ImageSize | null =>
  bytes.length > 24 && bytes.toString('latin1', 1, 4) === 'PNG'
    ? { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
    : null

const gif = (bytes: Buffer): ImageSize | null =>
  bytes.length > 10 && bytes.toString('latin1', 0, 3) === 'GIF'
    ? { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }
    : null

/** Поворот из EXIF: снимок с телефона лежит боком, а браузер показывает его прямо. */
const isTurned = (bytes: Buffer, at: number, length: number): boolean => {
  const start = at + 10
  if (bytes.toString('latin1', at + 4, at + 8) !== 'Exif' || start + 8 > bytes.length) return false
  const isLittle = bytes.toString('latin1', start, start + 2) === 'II'
  const u16 = (offset: number) =>
    isLittle ? bytes.readUInt16LE(offset) : bytes.readUInt16BE(offset)
  const u32 = (offset: number) =>
    isLittle ? bytes.readUInt32LE(offset) : bytes.readUInt32BE(offset)
  const table = start + u32(start + 4)
  const end = Math.min(bytes.length, at + 2 + length)
  if (table + 2 > end) return false
  const count = u16(table)

  for (let i = 0; i < count; i += 1) {
    const entry = table + 2 + i * 12
    if (entry + 12 > end) return false
    if (u16(entry) === 0x0112) return u16(entry + 8) >= 5
  }

  return false
}

const jpeg = (bytes: Buffer): ImageSize | null => {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let turned = false

  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1] ?? 0
    const length = bytes.readUInt16BE(at + 2)
    if (marker === 0xe1) turned ||= isTurned(bytes, at, length)
    // SOF0-SOF15, кроме таблиц Хаффмана (C4), JPG (C8) и арифметики (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const [height, width] = [bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 7)]

      return turned ? { width: height, height: width } : { width, height }
    }
    at += 2 + length
  }

  return null
}

const webp = (bytes: Buffer): ImageSize | null => {
  if (bytes.length < 30 || bytes.toString('latin1', 8, 12) !== 'WEBP') return null
  const kind = bytes.toString('latin1', 12, 16)
  if (kind === 'VP8X')
    return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 }
  if (kind === 'VP8 ') {
    return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff }
  }
  if (kind !== 'VP8L') return null
  const bits = bytes.readUInt32LE(21)

  return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
}

const svg = (bytes: Buffer): ImageSize | null => {
  const tag = /<svg\b[^>]*>/i.exec(bytes.toString('utf8', 0, 4096))?.[0]
  if (!tag) return null
  const side = (name: string) => {
    const value = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)\\s*(?:px)?\\s*["']`, 'i').exec(
      tag,
    )?.[1]

    return value ? Number(value) : 0
  }
  const box = /\sviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag)
  const width = side('width') || Number(box?.[1] ?? 0)
  const height = side('height') || Number(box?.[2] ?? 0)

  return { width, height }
}

export const imageSizeOf = (bytes: Buffer): ImageSize | null => {
  const size = png(bytes) ?? gif(bytes) ?? jpeg(bytes) ?? webp(bytes) ?? svg(bytes)
  const isSane =
    size && size.width >= 1 && size.height >= 1 && size.width < 1e5 && size.height < 1e5

  return isSane ? { width: Math.round(size.width), height: Math.round(size.height) } : null
}
