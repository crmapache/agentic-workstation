import { statfsSync } from 'node:fs'
import type { ServerResponse, IncomingMessage } from 'node:http'
import { createServer } from 'node:http'

import type { CloudInfo } from '@agentic-workstation/cloud-protocol/api'
import { pageLink } from '@agentic-workstation/cloud-protocol/pages-api'

import { Accounts } from './accounts.ts'
import { SignatureDesk } from './auth.ts'
import { readBody, TooLarge, BodyBudget, declaredBody } from './body.ts'
import type { Bucket } from './bucket.ts'
import { s3Bucket } from './bucket.ts'
import { clientIp, ANONYMOUS } from './callers.ts'
import type { Config } from './config.ts'
import { openDatabase } from './db.ts'
import type { Mailer } from './mail.ts'
import { logMailer, courierMailer } from './mail.ts'
import { Mirror } from './mirror.ts'
import { loadPageBundle } from './page-html.ts'
import { createSite } from './page-site.ts'
import { Pages } from './pages.ts'
import { Pairings } from './pairings.ts'
import { PartFiles } from './part-files.ts'
import { Parts } from './parts.ts'
import type { Take } from './rate-limit.ts'
import { RateLimit } from './rate-limit.ts'
import { Records } from './records.ts'
import type { CloudResponse } from './replies.ts'
import { busy, failure } from './replies.ts'
import { createRoutes } from './routes.ts'
import { SignIn } from './sign-in.ts'
import { Slots } from './slots.ts'
import { Space } from './space.ts'
import { Waiters } from './waiters.ts'

/**
 * Облако Agentic Workstation (ADR 0102): хранит записи аккаунта шифром и раздаёт их IDE на всех
 * компьютерах с тем же ключом аккаунта, а рядом - части файлов комментариев (ADR 0236). Ключа
 * шифра у сервера нет: он видит открытый ключ подписи, случайные id, размеры и непрозрачные
 * байты. О человеке знает только то, что тот дал при входе (ADR 0276): почту и имена компьютеров.
 * Открытыми он видит только страницы, которые автор сам отдал по ссылке (ADR 0279).
 */
export type Cloud = {
  /** Слушать порт и ответить, какой занят на деле: 0 - любой свободный (тесты). */
  listen: (port: number) => Promise<number>
  close: () => Promise<void>
  /** Убрать недогруженные файлы сейчас, не дожидаясь срока уборки; сколько их было. */
  sweep: () => number
  /** Начать копирование частей в бакет сейчас, не дожидаясь паузы. */
  mirror: () => void
}

const BASE_HEADERS = {
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** Как часто убирать файлы, которые не догрузились в срок. */
const SWEEP_MS = 10 * MINUTE

/**
 * Отказ до чтения тела оставляет тело в соединении, и Node выбрасывает его сам после ответа.
 * Тело чуть сверх предела так и выбрасывается: клиент дочитывает внятный ответ, а не обрыв
 * посреди отправки. Тело без длины или больше предела ещё на столько - соединение закрывается
 * сразу после ответа, гонять мегабайты вхолостую незачем.
 */
const DRAIN_BYTES = 1024 * 1024

const send = (response: ServerResponse, reply: CloudResponse, close = false) => {
  // Соединения уже нет (клиент ушёл, тело оборвано) - писать некуда.
  if (response.writableEnded || !response.socket || response.socket.destroyed) return

  // Байты части файла - как есть и с длиной: IDE сверяет, что часть пришла целиком.
  const body = 'bytes' in reply ? reply.bytes : JSON.stringify(reply.json)
  const type =
    'bytes' in reply
      ? { 'content-type': 'application/octet-stream', 'content-length': String(body.length) }
      : { 'content-type': 'application/json; charset=utf-8' }

  response.writeHead(reply.status, {
    ...BASE_HEADERS,
    ...reply.headers,
    ...type,
    ...(close ? { connection: 'close' } : {}),
  })
  response.end(body)
}

/** Нет ключа почты и не разработка: вход честно отвечает отказом, а код никуда не пишется. */
const noMailer: Mailer = {
  code: () => Promise.reject(new Error('нет ключа почты')),
  report: () => Promise.reject(new Error('нет ключа почты')),
}

const mailerOf = (config: Config, log: (line: string) => void): Mailer => {
  if (config.mailKey) return courierMailer(config.mailKey)

  return config.mailToLog ? logMailer(log) : noMailer
}

/** Имя узла для сравнения: регистр, точка в конце и порт по умолчанию ничего не значат. */
const hostOf = (host: string | undefined): string =>
  (host ?? '')
    .toLowerCase()
    .replace(/:(80|443)$/, '')
    .replace(/\.(?=$|:\d+$)/, '')

/** Свободное место на диске папки данных - то, что доступно процессу без root. */
const freeDiskBytes = (dir: string): number => {
  const stats = statfsSync(dir)

  return stats.bavail * stats.bsize
}

export const createCloud = (
  config: Config,
  log: (line: string) => void,
  now: () => number = Date.now,
  mailer: Mailer = mailerOf(config, log),
  bucket: Bucket | null = config.bucket && s3Bucket(config.bucket),
): Cloud => {
  const db = openDatabase(config.dataDir)
  const limiter = (limit: number, windowMs: number) =>
    new RateLimit({ limit, windowMs, maxKeys: config.maxTrackedKeys, now })
  const reads = limiter(config.readsPerMinute, MINUTE)
  const writes = limiter(config.writesPerMinute, MINUTE)
  const accounts = limiter(config.accountRequestsPerMinute, MINUTE)
  const newAccounts = limiter(config.newAccountsPerDay, DAY)
  // Пределы «на адрес» к анонимному не применяются (callers.ts): его держат пределы на аккаунт
  // и общие потолки.
  const perCaller = (limit: RateLimit, caller: string): Take =>
    caller === ANONYMOUS ? 'ok' : limit.take(caller)
  const budget = new BodyBudget(config.maxBodyMemoryBytes)
  const space = new Space(db, config, now)
  const files = new PartFiles(config.dataDir)
  const parts = new Parts(db, files, space, now, bucket)
  const mirror =
    bucket && new Mirror(db, files, bucket, { localDays: config.partsLocalDays, log, now })
  const signIn = new SignIn(config, now)
  const sweep = setInterval(() => parts.sweep(), SWEEP_MS).unref()
  const pages = new Pages(db, parts, space, now)
  const waiters = new Waiters({
    perAccount: config.maxWaitsPerAccount,
    perCaller: config.maxWaitsPerCaller,
    total: config.maxWaits,
  })
  const opens = limiter(config.readsPerMinute, MINUTE)
  const words = limiter(config.guestWordsPerMinute, MINUTE)
  const wordsADay = limiter(config.guestWordsPerDay, DAY)
  const wordsAPage = limiter(config.pageWordsPerHour, 60 * MINUTE)
  const reports = limiter(config.reportsPerDay, DAY)
  const lettersAPage = limiter(1, DAY)
  const lettersADay = limiter(config.reportLettersPerDay, DAY)
  const bundle = loadPageBundle(config.pageRoot)
  if (!bundle) log(`страница кита не собрана (${config.pageRoot}): публичные ссылки не откроются`)
  const site = createSite({
    pages,
    bundle,
    mailer,
    reportTo: config.reportTo,
    linkOf: (key) => pageLink(key, `https://${config.pagesHost}`),
    limits: {
      read: (caller) => perCaller(opens, caller),
      write: (caller, page) => {
        const takes = [() => perCaller(words, caller), () => perCaller(wordsADay, caller)]
        const refused = takes.map((take) => take()).find((take) => take !== 'ok')

        return refused ?? wordsAPage.take(page)
      },
      report: (caller) => perCaller(reports, caller),
      letter: (page) => {
        const own = lettersAPage.take(page)

        return own === 'ok' ? lettersADay.take('all') : own
      },
    },
    slots: new Slots({
      perKey: config.pageFilesPerCaller,
      total: config.pageFiles,
      waitMs: config.pageStallMs,
    }),
    stallMs: config.pageStallMs,
    hasRoom: () => freeDiskBytes(config.dataDir) >= config.minFreeDiskBytes,
    wake: (account) => waiters.wake(account),
    log,
  })
  const admit = createRoutes({
    records: new Records(db, space, config, now),
    parts,
    accounts: new Accounts(db, space, now),
    signIn,
    pairings: new Pairings(now),
    mailer,
    signatures: new SignatureDesk({ maxNonces: config.maxNonces }, now),
    waiters,
    pages,
    maxBodyBytes: config.maxBodyBytes,
    maxPartBytes: config.maxPartBytes,
    fromCaller: (caller, method) => perCaller(method === 'GET' ? reads : writes, caller),
    forAccount: (key) => accounts.take(key),
    newAccount: (caller) => perCaller(newAccounts, caller),
    hasRoom: () => freeDiskBytes(config.dataDir) >= config.minFreeDiskBytes,
    log,
  })
  const info: CloudInfo & { build: string; pages: boolean } = {
    service: 'agentic-workstation-cloud',
    protocol: 1,
    build: config.build,
    // Скрипт выкладки сверяет: образ без страницы кита отвечал бы на ссылки «страницы нет».
    pages: bundle !== null,
  }
  // Отмена каждого открытого запроса: при остановке сервера ждущие заборы отпускаются сразу и
  // не трогают уже закрытую базу.
  const open = new Set<AbortController>()

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    // Публичные страницы живут на своём домене (ADR 0279): ни подписи, ни API там нет.
    if (hostOf(request.headers.host) === hostOf(config.pagesHost))
      return site(
        request,
        response,
        clientIp(request, request.socket.remoteAddress, config.trustProxy),
      )

    const url = new URL(request.url ?? '/', 'http://cloud.local')
    const method = request.method ?? 'GET'

    if (url.pathname === '/healthz') return send(response, { status: 200, json: { ok: true } })
    if (url.pathname === '/v1/info') return send(response, { status: 200, json: info })

    // 'close' у ответа - и конец ответа, и уход клиента; у запроса он приходит уже после
    // чтения тела, поэтому уход клиента посреди ожидания видит только ответ.
    const gone = new AbortController()

    open.add(gone)
    response.on('close', () => {
      gone.abort()
      open.delete(gone)
    })

    const declared = declaredBody(request.headers)
    const unread = declared === 'unknown' || declared > config.maxBodyBytes + DRAIN_BYTES
    const admission = admit({
      method,
      url: request.url ?? '/',
      path: url.pathname,
      query: url.searchParams,
      host: request.headers.host ?? '',
      headers: request.headers,
      caller: clientIp(request, request.socket.remoteAddress, config.trustProxy),
      body: declared,
      signal: gone.signal,
    })

    if (admission.kind === 'refuse') return send(response, admission.reply, unread)
    if (!budget.reserve(admission.reserve)) return send(response, busy(), unread)

    // Место под тело занято до конца обработки: тело в памяти, пока запись не легла в базу.
    try {
      let body: Buffer

      try {
        body = await readBody(request, admission.limit)
      } catch (error) {
        if (error instanceof TooLarge)
          return send(
            response,
            failure('too-large', `The body is over ${admission.limit} bytes.`),
            true,
          )
        // Клиент оборвал отправку тела или не успел за requestTimeout - не ошибка сервера.
        if (gone.signal.aborted || request.destroyed) return

        throw error
      }

      const reply = await admission.run(body)

      if (reply) send(response, reply)
    } finally {
      budget.release(admission.reserve)
    }
  }

  const server = createServer(
    {
      headersTimeout: config.headersTimeoutMs,
      requestTimeout: config.requestTimeoutMs,
      // Сроки Node сверяет обходом соединений раз в этот промежуток. По умолчанию - 30 секунд,
      // и срок заголовков в 10 секунд на деле растягивался бы до 40.
      connectionsCheckingInterval: Math.min(1000, config.headersTimeoutMs / 5),
    },
    (request, response) => {
      handle(request, response).catch((error: unknown) => {
        log(`ошибка запроса: ${error instanceof Error ? error.stack : String(error)}`)

        if (!response.headersSent) send(response, failure('server', 'Server error.'))
        else response.end()
      })
    },
  )

  return {
    sweep: () => parts.sweep(),
    mirror: () => mirror?.kick(),
    listen: (port) =>
      new Promise((resolve) => {
        server.listen(port, () => {
          const address = server.address()

          mirror?.kick()
          resolve(typeof address === 'object' && address ? address.port : port)
        })
      }),
    close: () =>
      new Promise((resolve) => {
        for (const request of open) request.abort()

        for (const limit of [
          reads,
          writes,
          accounts,
          newAccounts,
          signIn,
          opens,
          words,
          wordsADay,
          wordsAPage,
          reports,
        ])
          limit.dispose()

        clearInterval(sweep)

        const mirrored = mirror?.stop()

        open.clear()
        server.closeAllConnections()
        // База закрывается последней: работник бакета дописывает в неё текущую часть.
        server.close(() => {
          void Promise.resolve(mirrored).finally(() => {
            db.close()
            resolve()
          })
        })
      }),
  }
}
