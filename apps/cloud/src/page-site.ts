import { createHash } from 'node:crypto'
import type { ServerResponse, IncomingMessage } from 'node:http'

import { z } from 'zod'

import { PAGE_KEY, REPORT_REASONS } from '@agentic-workstation/cloud-protocol/pages-api'
import { place, wordsShape } from '@agentic-workstation/artifact-kit/comments/place'
import { servedType } from '@agentic-workstation/artifact-kit/schema/plain'

import { readBody, TooLarge } from './body.ts'
import { ByteCache } from './byte-cache.ts'
import type { Mailer } from './mail.ts'
import type { PageBundle } from './page-html.ts'
import { FILE_CSP, goneHtml, PAGE_CSP, pageHtml, brotliPage } from './page-html.ts'
import type { Pages, PageAct, PublicPage } from './pages.ts'
import { PART_BYTES } from './pages.ts'
import type { Take } from './rate-limit.ts'
import { Refusal } from './replies.ts'
import type { Slots } from './slots.ts'

/**
 * Публичные страницы для гостей (ADR 0279): свой домен, без входа и без подписи. Гость - случайная
 * метка его браузера: сервер хранит только её отпечаток, свой на каждой странице, поэтому связать
 * комментарии одного человека на разных страницах нельзя. Адрес гостя держится в памяти для пределов
 * частоты и никуда не пишется.
 */
const BODY_BYTES = 16 * 1024
/** Готовых страниц в памяти: одну популярную ссылку открывают тысячи раз подряд. */
const PAGES_CACHE_BYTES = 64 * 1024 * 1024
const GUEST_KEY = /^[\w-]{20,64}$/

const BASE = {
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
}

const id = z.uuid()
const newThread = z.strictObject({ id, at: place, message: wordsShape })
const resolution = z.strictObject({ resolved: z.boolean() })
const complaint = z.strictObject({ reason: z.enum(REPORT_REASONS) })

export type SiteDeps = {
  pages: Pages
  /** Собранная страница кита; null - её нет, и ссылки отвечают «страницы нет». */
  bundle: PageBundle | null
  mailer: Mailer
  reportTo: string
  linkOf: (key: string) => string
  /** Пределы на адрес: открыть, написать, пожаловаться. */
  limits: {
    read: (caller: string) => Take
    /** Писать - с адреса и на страницу. */
    write: (caller: string, page: string) => Take
    report: (caller: string) => Take
    /** Письмо о жалобе: одно на страницу в сутки и немного на все - ящик общий с кодами входа. */
    letter: (page: string) => Take
  }
  /** Сколько файлов отдаётся разом. */
  slots: Slots
  /** Сколько ждать гостя, который перестал забирать ответ. */
  stallMs: number
  /** Есть ли место на диске: слова гостей ложатся в ту же базу, что и записи аккаунтов. */
  hasRoom: () => boolean
  /** Разбудить IDE автора: к его странице новое слово. */
  wake: (account: string) => void
  log: (line: string) => void
}

/** Собранная страница: как есть и сжатая. */
type ReadyPage = { bytes: number; plain: Buffer; small: Buffer }

type Ask = {
  request: IncomingMessage
  response: ServerResponse
  page: PublicPage
  /** Путь после имени страницы: `threads`, `f/<отпечаток>`. */
  rest: string[]
  query: URLSearchParams
  caller: string
}

const json = (response: ServerResponse, status: number, value: unknown) => {
  response.writeHead(status, {
    ...BASE,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  response.end(JSON.stringify(value))
}

const empty = (response: ServerResponse, status: number) => {
  response.writeHead(status, { ...BASE, 'cache-control': 'no-store' })
  response.end()
}

/** Метка гостя на этой странице: из его ключа и имени страницы, обратно не разворачивается. */
export const guestId = (key: string, page: string): string =>
  `g${createHash('sha256').update(`${page}:${key}`).digest('base64url').slice(0, 21)}`

export const createSite = (deps: SiteDeps) => {
  const { bundle } = deps
  const ready = new ByteCache<ReadyPage>(PAGES_CACHE_BYTES)
  const html = (
    response: ServerResponse,
    status: number,
    bytes: Buffer,
    csp = PAGE_CSP,
    isSmall = false,
  ) => {
    response.writeHead(status, {
      ...BASE,
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': csp,
      'cache-control': 'no-store',
      'content-length': String(bytes.length),
      ...(isSmall && { 'content-encoding': 'br' }),
    })
    response.end(bytes)
  }
  const gone = (response: ServerResponse) =>
    html(
      response,
      404,
      goneHtml({
        title: 'This page is not here',
        text: 'The link is wrong, or the author closed it.',
      }),
      "default-src 'none'; style-src 'unsafe-inline'",
    )

  /** Страница для гостя, собранная один раз на версию; null - содержания у сервера нет. */
  const readyPage = async (page: PublicPage, template: string): Promise<ReadyPage | null> => {
    const stamp = `${page.updatedAt}:${String(page.guests)}:${page.doc}`
    const known = ready.find(page.key, stamp)
    if (known) return known
    const doc = await deps.pages.docOf(page)
    if (!doc) return null
    const { palette, day, project } = page.info
    const plain = pageHtml(template, {
      title: page.title,
      lead: doc.lead ?? '',
      lang: doc.lang ?? 'en',
      data: {
        key: page.key,
        doc,
        info: { palette, day, ...(project && { project }) },
        threads: [],
        me: { uid: '', name: '' },
        canComment: page.guests,
      },
    })
    const small = brotliPage(plain)

    return ready.put(page.key, stamp, { bytes: plain.length + small.length, plain, small })
  }

  const showPage = async ({ request, response, page }: Ask) => {
    const body = bundle && (await readyPage(page, bundle.template))
    if (!body) return gone(response)
    const isSmall = String(request.headers['accept-encoding'] ?? '').includes('br')
    html(response, 200, isSmall ? body.small : body.plain, PAGE_CSP, isSmall)
  }

  const sendFile = async ({ request, response, page, rest, caller }: Ask) => {
    const src = `asset:${rest[1] ?? ''}`
    const file = page.files[src]
    if (!file) return empty(response, 404)
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '')
    const [from = '', to = ''] = range ? range.slice(1) : []
    const isPart = Boolean(range && (from || to))
    const start = from ? Number(from) : isPart ? Math.max(0, file.size - Number(to)) : 0
    const end = from && to ? Math.min(Number(to), file.size - 1) : file.size - 1
    if (start > end) return empty(response, 416)
    const served = servedType(file.type)
    const name = encodeURIComponent(file.name).replace(
      /['()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16)}`,
    )

    // Место занимается до заголовков: гость, которому его не хватило, получит честное «позже».
    const release = await deps.slots.acquire(caller)
    if (!release) return empty(response, 503)
    response.once('close', release)
    if (response.destroyed) return release()

    response.writeHead(isPart ? 206 : 200, {
      ...BASE,
      'content-type': served.type,
      'content-security-policy': FILE_CSP,
      ...(!served.isShown && { 'content-disposition': `attachment; filename*=UTF-8''${name}` }),
      // Имя файла - отпечаток байтов, но страницу могут закрыть: в общих кешах её файлам не место.
      'cache-control': 'private, max-age=86400',
      'accept-ranges': 'bytes',
      'content-length': String(end - start + 1),
      ...(isPart && { 'content-range': `bytes ${start}-${end}/${file.size}` }),
    })
    if (request.method === 'HEAD') return void response.end()

    for (let index = Math.floor(start / PART_BYTES); index * PART_BYTES <= end; index += 1) {
      if (response.destroyed) return
      const bytes = await deps.pages.filePart(page, src, index)
      const at = index * PART_BYTES
      // Части нет ни на диске, ни в бакете, или она не той длины: обрыв честнее, чем картинка с дырой
      // или байты сверх обещанных.
      if (bytes?.length !== Math.min(PART_BYTES, file.size - at)) return void response.destroy()
      const isMore = response.write(bytes.subarray(Math.max(0, start - at), end - at + 1))
      if (!isMore)
        await new Promise((resolve) => response.once('drain', resolve).once('close', resolve))
    }
    response.end()
  }

  const bodyOf = async <T>(request: IncomingMessage, schema: z.ZodType<T>): Promise<T> => {
    // Простую форму с чужого сайта браузер отправил бы за гостя без спроса, JSON - только с нашего.
    if (!/^application\/json\b/i.test(String(request.headers['content-type'] ?? '')))
      throw new Refusal('bad-request', 'Send JSON.')
    const parsed = schema.safeParse(
      JSON.parse((await readBody(request, BODY_BYTES)).toString('utf8')),
    )
    if (!parsed.success) throw new Refusal('bad-request', 'Not what this address takes.')

    return parsed.data
  }

  /** Слова гостя: имя его, метка - наша, время ставит база. */
  const actOf = async (ask: Ask, guest: string): Promise<{ act: PageAct; name: string } | null> => {
    const { request, rest } = ask
    const [, thread = '', kind, message = ''] = rest
    const isOk = (value: string) => id.safeParse(value).success
    const spoken = (words: z.infer<typeof wordsShape>) => ({ ...words, uid: guest, time: 0 })
    if (request.method === 'POST' && rest.length === 1) {
      const { message: words, ...place } = await bodyOf(request, newThread)

      return { act: { act: 'add', thread: { ...place, message: spoken(words) } }, name: words.by }
    }
    if (!isOk(thread)) return null
    if (request.method === 'POST' && kind === 'messages' && !message) {
      const words = await bodyOf(request, wordsShape)

      return { act: { act: 'reply', threadId: thread, message: spoken(words) }, name: words.by }
    }
    if (request.method === 'POST' && kind === 'resolve') {
      const { resolved } = await bodyOf(request, resolution)

      return { act: { act: 'resolve', threadId: thread, resolved }, name: '' }
    }
    if (request.method !== 'DELETE') return null
    if (kind === undefined) return { act: { act: 'remove-thread', threadId: thread }, name: '' }

    return kind === 'messages' && isOk(message)
      ? { act: { act: 'remove-message', threadId: thread, messageId: message }, name: '' }
      : null
  }

  const threads = async (ask: Ask) => {
    const { request, response, page, query, caller } = ask
    const key = String(request.headers['x-guest'] ?? '')
    if (!page.guests || !GUEST_KEY.test(key)) return empty(response, 404)
    const guest = guestId(key, page.key)

    if (request.method === 'GET') {
      const revision = deps.pages.revisionOf(page.key)
      if (query.get('since') === String(revision)) return empty(response, 204)

      const threads = deps.pages.threadsJson(page.key)
      const tail = Buffer.from(`,"me":${JSON.stringify(guest)},"revision":${revision}}`)
      const head = Buffer.from('{"threads":')
      response.writeHead(200, {
        ...BASE,
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': String(head.length + threads.length + tail.length),
      })
      response.write(head)
      response.write(threads)

      return void response.end(tail)
    }
    if (request.method !== 'DELETE' && !deps.hasRoom()) return empty(response, 507)
    if (deps.limits.write(caller, page.key) !== 'ok') return empty(response, 429)
    const said = await actOf(ask, guest)
    if (!said) return empty(response, 404)
    deps.pages.act(page, { uid: guest, name: said.name }, said.act)
    deps.wake(page.account)

    return json(response, 200, { ok: true })
  }

  const report = async ({ request, response, page, caller }: Ask) => {
    if (deps.limits.report(caller) !== 'ok') return empty(response, 429)
    const { reason } = await bodyOf(request, complaint)
    deps.pages.report(page.key, reason)
    deps.log(`жалоба на страницу ${page.key}: ${reason}`)
    if (deps.reportTo && deps.limits.letter(page.key) === 'ok') {
      deps.mailer
        .report(deps.reportTo, deps.linkOf(page.key), reason)
        .catch((error: unknown) => deps.log(`письмо о жалобе не ушло: ${String(error)}`))
    }

    return json(response, 200, { ok: true })
  }

  const answer = async (request: IncomingMessage, response: ServerResponse, caller: string) => {
    // Гость, который перестал читать, не держит ответ в памяти вечно.
    response.setTimeout(deps.stallMs, () => response.destroy())
    const url = new URL(request.url ?? '/', 'http://pages.local')
    const method = request.method ?? 'GET'
    const isRead = method === 'GET' || method === 'HEAD'
    if (deps.limits.read(caller) !== 'ok') return empty(response, 429)
    if (url.pathname === '/robots.txt') {
      response.writeHead(200, { ...BASE, 'content-type': 'text/plain' })

      return void response.end('User-agent: *\nDisallow: /\n')
    }
    const file = isRead ? bundle?.assets.get(url.pathname) : undefined
    if (file) {
      const isSmall = file.brotli && String(request.headers['accept-encoding'] ?? '').includes('br')
      const body = isSmall && file.brotli ? file.brotli : file.plain
      response.writeHead(200, {
        ...BASE,
        'content-type': file.type,
        'cache-control': 'public, max-age=31536000, immutable',
        'content-length': String(body.length),
        vary: 'accept-encoding',
        ...(isSmall && { 'content-encoding': 'br' }),
      })

      return void response.end(method === 'HEAD' ? undefined : body)
    }

    const [key = '', ...rest] = url.pathname.split('/').filter(Boolean)
    const page = PAGE_KEY.test(key) ? deps.pages.find(key) : null
    if (!page) return gone(response)
    const ask: Ask = { request, response, page, rest, query: url.searchParams, caller }
    if (rest.length === 0) return isRead ? showPage(ask) : empty(response, 405)
    if (rest[0] === 'f' && rest.length === 2 && isRead) return sendFile(ask)
    if (rest[0] === 'threads') return threads(ask)
    if (rest[0] === 'report' && method === 'POST') return report(ask)

    return empty(response, 404)
  }

  return async (
    request: IncomingMessage,
    response: ServerResponse,
    caller: string,
  ): Promise<void> => {
    try {
      await answer(request, response, caller)
    } catch (error) {
      if (response.headersSent) return void response.destroy()
      if (error instanceof Refusal) return empty(response, error.reply.status)
      if (error instanceof TooLarge) return empty(response, 413)
      if (error instanceof SyntaxError) return empty(response, 400)

      throw error
    }
  }
}
