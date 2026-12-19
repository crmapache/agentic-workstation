import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { Server, ServerResponse, IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

import { isRecord } from '@shared/records'
import type { Task } from '@shared/tasks'
import { SECOND_MS } from '@shared/time-units'

import type { BrowserChecks } from '../browser/browser-checks'
import { BrowserError } from '../browser/browser-error'
import type { CheckGrant, CheckBrowserPort } from './task-checks'

/**
 * Мост проверки к браузеру (ADR 0241): на время проверки команда получает адрес на 127.0.0.1 и
 * одноразовый ключ (`AW_BROWSER_URL`, `AW_BROWSER_TOKEN`). Ключ годится только этой проверке -
 * её задание, профиль и разрешённые адреса - и гаснет с её концом. Сервер слушает, пока идёт
 * хоть одна проверка с браузером, и только свою машину.
 */

/** Тело запроса: выражение и адрес - не страница целиком. */
const BODY_MAX = 256 * 1024

/** Ответ - значение JSON; больше - это уже не проверка, а выгрузка страницы. */
const RESULT_MAX = 1024 * 1024

/** Чтение по умолчанию и потолок одного чтения: проверку держит её собственный таймаут. */
const READ_DEFAULT_MS = 30 * SECOND_MS

const PATH = '/browser/eval'

type Grant = { task: Task; endsAt: number; abort: AbortController }

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex')

/** Тело запроса: JSON {url, js} или сам JS с адресом в строке запроса (?url=). */
export const readRequestOf = (
  body: string,
  query: URLSearchParams,
): { url: string; js: string; timeoutMs: number | null } | string => {
  const queried = query.get('url')

  if (queried) return { url: queried, js: body, timeoutMs: null }

  let parsed: unknown

  try {
    parsed = JSON.parse(body)
  } catch {
    return 'The body is JSON {"url": "...", "js": "..."} or JS with ?url= in the address.'
  }

  if (!isRecord(parsed) || typeof parsed['url'] !== 'string' || typeof parsed['js'] !== 'string') {
    return 'The body needs "url" and "js" strings.'
  }

  const timeout = parsed['timeout_ms']

  return {
    url: parsed['url'],
    js: parsed['js'],
    timeoutMs: typeof timeout === 'number' && timeout > 0 ? timeout : null,
  }
}

const reply = (response: ServerResponse, status: number, payload: object) => {
  const text = JSON.stringify(payload)

  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(text)
}

const bodyOf = (request: IncomingMessage): Promise<string | null> =>
  new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0

    request.on('data', (chunk: Buffer) => {
      size += chunk.length

      if (size > BODY_MAX) {
        resolve(null)
        request.destroy()

        return
      }

      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', () => resolve(null))
  })

export class CheckBridge implements CheckBrowserPort {
  private server: Server | null = null
  private port = 0
  private starting: Promise<number> | null = null
  /** Ключи идущих проверок - хешем, ключ целиком знает только команда. */
  private readonly grants = new Map<string, Grant>()

  constructor(private readonly reader: () => BrowserChecks | null) {}

  async grant(task: Task): Promise<CheckGrant | string> {
    if (!this.reader()) return 'The Browser connector is turned off: the check cannot read Chrome.'

    const port = await this.listen().catch(() => 0)

    if (!port) return 'The IDE could not open the local address for the browser.'

    const token = randomBytes(32).toString('base64url')
    const hash = hashOf(token)
    const entry: Grant = {
      task,
      endsAt: Date.now() + task.check.timeoutSec * SECOND_MS,
      abort: new AbortController(),
    }

    this.grants.set(hash, entry)

    return {
      env: { AW_BROWSER_URL: `http://127.0.0.1:${port}${PATH}`, AW_BROWSER_TOKEN: token },
      release: () => {
        entry.abort.abort()
        this.grants.delete(hash)

        if (this.grants.size === 0) this.close()
      },
    }
  }

  async forget(taskId: string): Promise<void> {
    await this.reader()?.forget(taskId)
  }

  /** Выход из IDE: ключи гаснут, сервер закрывается. */
  close(): void {
    for (const grant of this.grants.values()) grant.abort.abort()

    this.grants.clear()
    this.server?.close()
    this.server = null
    this.starting = null
    this.port = 0
  }

  private listen(): Promise<number> {
    if (this.server && this.port) return Promise.resolve(this.port)

    this.starting ??= new Promise<number>((resolve, reject) => {
      const server = createServer((request, response) => void this.handle(request, response))

      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => {
        this.server = server
        this.port = (server.address() as AddressInfo).port
        resolve(this.port)
      })
    }).finally(() => {
      this.starting = null
    })

    return this.starting
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    const host = (request.headers.host ?? '').replace(/:\d+$/, '')
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')

    if (host !== '127.0.0.1' && host !== 'localhost') {
      return reply(response, 403, { ok: false, error: 'Wrong host.' })
    }
    if (request.method !== 'POST' || url.pathname !== PATH) {
      return reply(response, 404, { ok: false, error: `POST ${PATH} only.` })
    }

    const token = (request.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
    const grant = token ? this.grants.get(hashOf(token)) : undefined

    if (!grant)
      return reply(response, 401, { ok: false, error: 'The key is wrong or the check has ended.' })

    const body = await bodyOf(request)

    if (body === null)
      return reply(response, 413, { ok: false, error: 'The request is too large.' })

    const read = readRequestOf(body, url.searchParams)

    if (typeof read === 'string') return reply(response, 400, { ok: false, error: read })

    await this.read(grant, read, response)
  }

  private async read(
    grant: Grant,
    read: { url: string; js: string; timeoutMs: number | null },
    response: ServerResponse,
  ) {
    const reader = this.reader()
    const left = grant.endsAt - Date.now()
    const { task } = grant

    if (!reader || !task.check.browser) {
      return reply(response, 503, { ok: false, error: 'The Browser connector is turned off.' })
    }

    try {
      const value = await reader.read({
        taskId: task.id,
        projectPath: task.projectPath,
        profile: task.check.browser.profile,
        origins: task.check.browser.origins,
        url: read.url,
        expression: read.js,
        timeoutMs: Math.max(1000, Math.min(read.timeoutMs ?? READ_DEFAULT_MS, left)),
        signal: grant.abort.signal,
      })
      const text = JSON.stringify({ ok: true, value })

      if (text.length > RESULT_MAX) {
        return reply(response, 502, { ok: false, error: 'The result is larger than 1 MB.' })
      }

      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
      response.end(text)
    } catch (error) {
      const said = error instanceof Error ? error.message : String(error)
      const refused = error instanceof BrowserError && error.code === 'bad-request'

      reply(response, refused ? 403 : 502, { ok: false, error: said })
    }
  }
}
