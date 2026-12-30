import { sep, join, extname, normalize } from 'node:path'

import { protocol } from 'electron'

import { CANVAS_HOST, PAGE_SCHEME } from '@shared/artifacts'

import { CANVAS_ENTRY } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { CanvasDoc } from '@agentic-workstation/artifact-kit/canvas/plain'
import type { IdePageData } from '@agentic-workstation/artifact-kit/page/messages'
import { servedType } from '@agentic-workstation/artifact-kit/schema/plain'

import { answerCanvas, canvasFileOf } from './canvas-pages'
import { refuse, sendFile, plainPath } from './page-reply'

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
  /** Содержание холста (ADR 0315); null - это страница или байтов здесь ещё нет. */
  canvas: (id: string, version: string) => Promise<CanvasDoc | null>
  /** Все ли файлы холста на этом компьютере. */
  isWhole: (version: string, doc: CanvasDoc) => Promise<boolean>
}

/**
 * Схема объявляется до готовности приложения: иначе у страницы нет ни своего адреса, ни fetch. corsEnabled - ради
 * холста: он живёт без адреса, и Chromium без этого не грузит ему даже его собственные модули.
 */
export const declarePageScheme = () =>
  protocol.registerSchemesAsPrivileged([
    {
      scheme: PAGE_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true,
        corsEnabled: true,
      },
    },
  ])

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

/** Файл сохранённого холста - фрейму окна и вкладке браузера (artifact-browser.ts). */
export const answerSavedCanvas = async (
  host: PagesHost,
  ask: { id: string; version: string; path: string; base: string; range: string | null },
): Promise<Response> => {
  const { id, version, path, base, range } = ask
  const doc = await host.canvas(id, version)
  // Приехал не весь холст: вместо сломанной страницы окно скажет, чего ждёт.
  if (!doc || (path === CANVAS_ENTRY && !(await host.isWhole(version, doc)))) return refuse(404)

  return answerCanvas({
    path,
    base,
    range,
    root: host.root,
    file: (name) => {
      const src = canvasFileOf(doc, name)

      return src ? host.file(id, version, src) : Promise.resolve(null)
    },
  })
}

const answerPage = (host: PagesHost, request: Request): Promise<Response> => {
  const { pathname, hostname } = new URL(request.url)
  if (request.method === 'GET' && hostname.startsWith(CANVAS_HOST)) {
    const [, version = '', ...parts] = pathname.split('/')
    const path = plainPath(parts)

    return path === null
      ? Promise.resolve(refuse(404))
      : answerSavedCanvas(host, {
          id: hostname.slice(CANVAS_HOST.length),
          version,
          path,
          base: `/${version}/`,
          range: request.headers.get('range'),
        })
  }
  const [, id = '', version = '', ...rest] = pathname.split('/')
  const path = plainPath(rest)
  if (request.method !== 'GET' || hostname !== 'pages' || !id || !version || path === null)
    return Promise.resolve(refuse(404))

  return answerAsk(host, {
    id,
    version,
    path,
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
