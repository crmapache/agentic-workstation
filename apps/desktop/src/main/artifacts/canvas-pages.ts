import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { BRIDGE_PATH } from '@agentic-workstation/artifact-kit/canvas/messages'
import { CANVAS_ENTRY, canvasTypeOf } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { CanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'

import { refuse, sendFile } from './page-reply'

/**
 * Раздача холста (ADR 0315). Внутри - скрипт, написанный моделью, поэтому адреса у него нет вовсе (sandbox без
 * allow-same-origin): ни окна IDE, ни других страниц, ни памяти браузера он не достаёт. Запросы наружу закрывает
 * CSP: всё, что холсту нужно, лежит в нём самом. Всплывающих окон и alert нет: alert
 * остановил бы всё окно IDE.
 */
export const CANVAS_CSP = [
  'sandbox allow-scripts allow-forms',
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:",
  "style-src 'self' 'unsafe-inline' data: blob:",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  // Вложить можно свою же страницу: так показывают экран телефона рядом с описанием.
  "frame-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

/** У холста нет адреса, и свои же модули и шрифты для него чужие: без этих заголовков они не грузятся. */
const headersOf = (type: string): Record<string, string> => ({
  'content-type': type,
  'content-security-policy': CANVAS_CSP,
  'access-control-allow-origin': '*',
  'cross-origin-resource-policy': 'cross-origin',
  'x-content-type-options': 'nosniff',
  'x-dns-prefetch-control': 'off',
  'cache-control': 'no-cache',
})

/** Где кончается doctype (0 - его нет). Перебором, а не выражением: снимок DOM начинается с десятков комментариев. */
const doctypeEnd = (html: string): number => {
  for (let at = 0; at < html.length;) {
    const rest = html.slice(at, at + 9).toLowerCase()
    if (/^\s/.test(rest)) at += 1
    else if (rest.startsWith('<!--')) {
      const end = html.indexOf('-->', at)
      if (end === -1) return 0
      at = end + 3
    } else return rest === '<!doctype' ? html.indexOf('>', at) + 1 : 0
  }

  return 0
}

/**
 * Мост - первым скриптом страницы, раньше любого её. Сразу за doctype, а не в head: парсер сам кладёт такой
 * скрипт в head, а искать в чужой разметке нужный тег не приходится.
 */
export const withBridge = (html: string, bridge: string): string => {
  const end = doctypeEnd(html)

  return `${html.slice(0, end)}<script src="${bridge}"></script>${html.slice(end)}`
}

/** Разметка словами: PowerShell пишет файлы в UTF-16, а метка порядка байтов сдвинула бы страницу вниз. */
export const htmlOf = (bytes: Uint8Array): string => {
  const [first, second] = bytes
  const encoding =
    first === 0xff && second === 0xfe
      ? 'utf-16le'
      : first === 0xfe && second === 0xff
        ? 'utf-16be'
        : 'utf-8'

  return new TextDecoder(encoding).decode(bytes)
}

/** Файл холста: байты в памяти (черновик) или путь на диске (сохранённая версия). */
export type CanvasFile = { bytes: Buffer } | { path: string }

export type CanvasAsk = {
  /** Путь внутри холста. */
  path: string
  /** Адрес корня холста: от него страница берёт мост. */
  base: string
  range: string | null
  /** Папка сборки кита: в ней лежит мост. */
  root: string
  file: (path: string) => Promise<CanvasFile | null>
}

export const answerCanvas = async ({
  path,
  base,
  range,
  root,
  file,
}: CanvasAsk): Promise<Response> => {
  if (path === BRIDGE_PATH)
    return sendFile(
      join(root, 'canvas-bridge.js'),
      headersOf('text/javascript; charset=utf-8'),
      null,
    )
  const name = path === '' || path.endsWith('/') ? `${path}${CANVAS_ENTRY}` : path
  // Файл спрашивают и у незнакомого типа: проверка черновика так узнаёт, чего странице не хватает.
  const found = await file(name.normalize('NFC'))
  const type = canvasTypeOf(name)
  if (type === null || !found) return refuse(404)

  if (type.startsWith('text/html')) {
    const bytes = 'bytes' in found ? found.bytes : await readFile(found.path)

    return new Response(withBridge(htmlOf(bytes), `${base}${BRIDGE_PATH}`), {
      headers: headersOf(type),
    })
  }

  return 'bytes' in found
    ? new Response(new Uint8Array(found.bytes), { headers: headersOf(type) })
    : sendFile(found.path, headersOf(type), range)
}

/** Адрес файла холста в сохранённой версии; null - такого файла в ней нет. */
export const canvasFileOf = (doc: CanvasDoc, path: string): string | null =>
  Object.hasOwn(doc.files, path) ? (doc.files[path] ?? null) : null
