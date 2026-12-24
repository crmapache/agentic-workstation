import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { Server, ServerResponse, IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { answerAsk } from './artifact-pages'
import type { PagesHost } from './artifact-pages'

const LOOPBACK = '127.0.0.1'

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
  private readonly keys = new Map<string, string>()

  constructor(private readonly host: BrowserHost) {}

  /** Адрес страницы для браузера. Одна страница - один адрес: обновил вкладку - видна свежая версия. */
  async urlOf(id: string): Promise<string> {
    this.starting ??= this.start()
    const port = await this.starting
    const known = [...this.keys].find(([, page]) => page === id)?.[0]
    const key = known ?? randomBytes(24).toString('base64url')
    this.keys.set(key, id)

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
    response.writeHead(reply.status, {
      ...Object.fromEntries(reply.headers),
      // Адрес страницы не уходит сайтам, на которые с неё переходят, а чужая страница её не встроит.
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'cross-origin-resource-policy': 'same-origin',
    })
    if (!reply.body) return void response.end()

    // Человек закрыл вкладку посреди видео: обрыв - не ошибка.
    await pipeline(Readable.fromWeb(reply.body), response).catch(() => undefined)
  }

  private reply(request: IncomingMessage): Promise<Response> {
    const refuse = () => Promise.resolve(new Response(null, { status: 404 }))
    const { port } = this.server?.address() as AddressInfo
    if (request.method !== 'GET' || request.headers.host !== `${LOOPBACK}:${port}`) return refuse()

    const [, key = '', ...rest] = new URL(request.url ?? '/', `http://${LOOPBACK}`).pathname.split(
      '/',
    )
    const id = this.keys.get(key)
    const version = id && this.host.versionOf(id)
    if (!id || !version || rest.length === 0) return refuse()

    return answerAsk(this.host, {
      id,
      version,
      path: rest.join('/'),
      range: request.headers.range ?? null,
      entry: 'local.html',
    })
  }
}
