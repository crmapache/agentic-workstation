import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { sep, join, extname, normalize } from 'node:path'
import { Readable } from 'node:stream'

import { protocol } from 'electron'

import { PAGE_SCHEME } from '@shared/artifacts'

import type { IdePageData } from '@agentic-workstation/artifact-kit/page/messages'
import { servedType } from '@agentic-workstation/artifact-kit/schema/plain'

/**
 * Страницы артефактов внутри IDE (ADR 0278). Фрейм открывает `aw-page://pages/<id>/<версия>/`, а
 * отдаёт его главный процесс: сборку кита, содержание страницы и её файлы. У страницы свой адрес и
 * свой CSP: до окна IDE, его данных и сети она не дотягивается, даже если в кит попадёт чужой скрипт.
 */
export const PAGE_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "media-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

/** Файл автора (svg в том числе) открывают только картинкой или звуком: сам он ничего не исполняет. */
const FILE_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
}

export type PagesHost = {
  /** Папка сборки кита: ide.html, local.html и assets/. */
  root: string
  page: (id: string, version: string) => Promise<IdePageData | null>
  file: (id: string, version: string, src: string) => Promise<{ path: string; type: string } | null>
}

/** Схема объявляется до готовности приложения: иначе у страницы нет ни своего адреса, ни fetch. */
export const declarePageScheme = () =>
  protocol.registerSchemesAsPrivileged([
    {
      scheme: PAGE_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
    },
  ])

const refuse = (status: number) => new Response(null, { status })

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

const sendFile = async (path: string, headers: Record<string, string>, range: string | null) => {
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

const FILE = /^f\/([0-9a-f]{64})$/

/** Что спросили у страницы: какую её версию, какой файл внутри неё и какой кусок файла. */
export type PageAsk = {
  id: string
  version: string
  path: string
  range: string | null
  /** Вход сборки: фрейм окна или браузер автора. */
  entry: 'ide.html' | 'local.html'
}

const answerPage = (host: PagesHost, request: Request): Promise<Response> => {
  const { pathname, hostname } = new URL(request.url)
  const [, id = '', version = '', ...rest] = pathname.split('/')
  if (request.method !== 'GET' || hostname !== 'pages' || !id || !version)
    return Promise.resolve(refuse(404))

  return answerAsk(host, {
    id,
    version,
    path: decodeURIComponent(rest.join('/')),
    range: request.headers.get('range'),
    entry: 'ide.html',
  })
}

/** Ответ страницы - один и для фрейма окна, и для браузера (artifact-browser.ts). */
export const answerAsk = async (host: PagesHost, ask: PageAsk): Promise<Response> => {
  const { id, version, path, range, entry } = ask

  if (path === '' || path === 'page.json') {
    if (path === '') {
      return sendFile(
        join(host.root, entry),
        { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': PAGE_CSP },
        null,
      )
    }
    const page = await host.page(id, version)

    return page ? Response.json(page, { headers: { 'cache-control': 'no-store' } }) : refuse(404)
  }

  const sha = FILE.exec(path)?.[1]
  if (sha) {
    const file = await host.file(id, version, `asset:${sha}`)

    return file
      ? sendFile(
          file.path,
          {
            'content-type': servedType(file.type).type,
            'content-security-policy': FILE_CSP,
            'x-content-type-options': 'nosniff',
          },
          range,
        )
      : refuse(404)
  }

  // Остальное - только сборка кита: путь не выводит из её папки.
  const target = normalize(join(host.root, path))
  const type = TYPES[extname(target)]
  if (!path.startsWith('assets/') || !type || !target.startsWith(host.root + sep))
    return refuse(404)

  return sendFile(
    target,
    { 'content-type': type, 'cache-control': 'max-age=31536000, immutable' },
    null,
  )
}

export const servePages = (host: PagesHost) =>
  protocol.handle(PAGE_SCHEME, (request) => answerPage(host, request))
