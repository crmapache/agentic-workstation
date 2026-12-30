import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { Server, ServerResponse, IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import type { CanvasTabData } from '@agentic-workstation/artifact-kit/canvas/messages'

import { answerAsk, answerSavedCanvas } from './artifact-pages'
import type { PagesHost } from './artifact-pages'
import { refuse, sendFile, plainPath } from './page-reply'

const LOOPBACK = '127.0.0.1'

/** Холст во вкладке - за этой папкой: `c/<версия>/index.html`. */
const CANVAS_FOLDER = 'c'

/**
 * Вкладка с холстом (ADR 0315): наша страница во весь экран, холст - фрейм в ней. frame-src держит его на
 * этом адресе: увести вкладку на чужой сайт с данными в адресе скрипт холста не сможет.
 */
const TAB_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  "frame-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

/** Адрес страницы не уходит сайтам, на которые с неё переходят. */
const QUIET_HEADERS = { 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }

/** И чужая страница её не встроит. */
const OWN_HEADERS = {
  ...QUIET_HEADERS,
  'x-frame-options': 'DENY',
  'cross-origin-resource-policy': 'same-origin',
}

const withHeaders = (reply: Response, headers: Readonly<Record<string, string>>): Response => {
  for (const [name, value] of Object.entries(headers)) reply.headers.set(name, value)

  return reply
}

export type BrowserHost = PagesHost & {
  /** Показанная версия страницы; null - страницы больше нет или она в корзине. */
  versionOf: (id: string) => string | null
}

/**
 * Приватная страница в браузере автора (ADR 0283). Отдаёт её сама IDE со своего адреса на 127.0.0.1:
 * наружу ничего не уходит, шифр облака не снимается. Сервер поднимается с первой открытой страницей и
 * живёт, пока жива IDE. Адрес знает только браузер, которому его дали: в нём случайный ключ страницы,
 * а чужое имя узла получает отказ - так сайт, подставивший свой домен на 127.0.0.1, страницу не прочтёт.
 */
export class BrowserPages {
  private server: Server | null = null
  private starting: Promise<number> | null = null
  private readonly keys = new Map<string, { id: string; version: string | null }>()

  constructor(private readonly host: BrowserHost) {}

  /**
   * Адрес страницы для браузера. Одна страница - один адрес: обновил вкладку - видна свежая версия. version -
   * открыть именно её: человек смотрит прежнюю, и у неё адрес свой.
   */
  async urlOf(id: string, version: string | null = null): Promise<string> {
    this.starting ??= this.start()
    const port = await this.starting
    const known = [...this.keys].find(([, page]) => page.id === id && page.version === version)?.[0]
    const key = known ?? randomBytes(24).toString('base64url')
    this.keys.set(key, { id, version })

    return `http://${LOOPBACK}:${port}/${key}/`
  }

  async stop() {
    const { server } = this
    this.server = null
    this.starting = null
    if (!server) return
    server.closeAllConnections()
    await new Promise<void>((done) => server.close(() => done()))
  }

  private start(): Promise<number> {
    const server = createServer((request, response) => {
      this.answer(request, response).catch((error: unknown) => {
        console.warn('[artifacts] страница в браузере не ответила:', error)
        response.destroy()
      })
    })
    this.server = server

    return new Promise((done, fail) => {
      server.once('error', (error) => {
        this.starting = null
        fail(error)
      })
      server.listen(0, LOOPBACK, () => done((server.address() as AddressInfo).port))
    })
  }

  private async answer(request: IncomingMessage, response: ServerResponse) {
    const reply = await this.reply(request)
    response.writeHead(reply.status, Object.fromEntries(reply.headers))
    if (!reply.body) return void response.end()

    // Человек закрыл вкладку посреди видео: обрыв - не ошибка.
    await pipeline(Readable.fromWeb(reply.body), response).catch(() => undefined)
  }

  private async reply(request: IncomingMessage): Promise<Response> {
    const { port } = this.server?.address() as AddressInfo
    if (request.method !== 'GET' || request.headers.host !== `${LOOPBACK}:${port}`)
      return refuse(404)

    const [, key = '', ...rest] = new URL(request.url ?? '/', `http://${LOOPBACK}`).pathname.split(
      '/',
    )
    const page = this.keys.get(key)
    // Страница в корзине или стёрта - прежняя её версия тоже не открывается.
    const shown = page && this.host.versionOf(page.id)
    const path = plainPath(rest)
    if (!page || !shown || rest.length === 0 || path === null) return refuse(404)
    const place = { id: page.id, version: page.version ?? shown, path }
    const range = request.headers.range ?? null
    const canvas = await this.host.canvas(place.id, place.version)

    return canvas
      ? this.canvasReply(canvas.title, key, place, range)
      : withHeaders(
          await answerAsk(this.host, { ...place, range, entry: 'local.html' }),
          OWN_HEADERS,
        )
  }

  private async canvasReply(
    title: string,
    key: string,
    { id, version, path }: { id: string; version: string; path: string },
    range: string | null,
  ): Promise<Response> {
    if (path === '') {
      const html = {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': TAB_CSP,
      }

      return withHeaders(
        await sendFile(join(this.host.root, 'canvas.html'), html, null),
        OWN_HEADERS,
      )
    }
    if (path === 'page.json') {
      const tab: CanvasTabData = { title, src: `${CANVAS_FOLDER}/${version}/index.html` }

      return withHeaders(
        Response.json(tab, { headers: { 'cache-control': 'no-store' } }),
        OWN_HEADERS,
      )
    }
    const [folder, asked = '', ...parts] = path.split('/')
    if (folder !== CANVAS_FOLDER) {
      return withHeaders(
        await answerAsk(this.host, { id, version, path, range, entry: 'local.html' }),
        OWN_HEADERS,
      )
    }

    // Версия стоит в адресе: вкладку не обновляли, а холст уже новый - прежние файлы ещё нужны ей. Рамки
    // X-Frame-Options здесь нет: холст открывает фреймом наша вкладка, а чужая страница не знает ключа.
    return withHeaders(
      await answerSavedCanvas(this.host, {
        id,
        version: asked,
        path: parts.join('/'),
        base: `/${key}/${CANVAS_FOLDER}/${asked}/`,
        range,
      }),
      QUIET_HEADERS,
    )
  }
}
