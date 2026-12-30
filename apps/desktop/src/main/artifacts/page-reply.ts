import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'

/** Ответы фрейму и браузеру: отказ и файл с диска, целиком или куском. Одни у страницы и у холста. */
export const refuse = (status: number): Response => new Response(null, { status })

/** Кусок файла по заголовку Range: без него видео не перематывается. */
const rangeOf = (header: string | null, size: number): { start: number; end: number } | null => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!match || size === 0) return null
  const [, from = '', to = ''] = match
  if (!from && !to) return null
  const start = from ? Number(from) : Math.max(0, size - Number(to))
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1

  return start <= end && start < size ? { start, end } : null
}

export const sendFile = async (
  path: string,
  headers: Record<string, string>,
  range: string | null,
): Promise<Response> => {
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) return refuse(404)
  const part = rangeOf(range, info.size)
  const stream = createReadStream(path, part ?? {})

  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
    status: part ? 206 : 200,
    headers: {
      ...headers,
      'accept-ranges': 'bytes',
      'content-length': String(part ? part.end - part.start + 1 : info.size),
      ...(part && { 'content-range': `bytes ${part.start}-${part.end}/${info.size}` }),
    },
  })
}

/** Путь из адреса словами; испорченная кодировка - такого файла нет. */
export const plainPath = (parts: readonly string[]): string | null => {
  try {
    return decodeURIComponent(parts.join('/'))
  } catch {
    return null
  }
}
