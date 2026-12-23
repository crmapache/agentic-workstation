import { rmSync, existsSync, mkdtempSync, readdirSync } from 'node:fs'
import type { IncomingHttpHeaders } from 'node:http'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import type { SQLInputValue } from 'node:sqlite'
import { DatabaseSync } from 'node:sqlite'

import { afterEach } from 'vitest'

import { ACCOUNT_LIMIT_BYTES } from '@agentic-workstation/cloud-protocol/account-api'
import type {
  PushRecord,
  PullResponse,
  PushResponse,
  PutPartResponse,
  DeletePartsResponse,
} from '@agentic-workstation/cloud-protocol/api'
import {
  MAX_PART_BYTES,
  MAX_PUSH_BYTES,
  PULL_PAGE_BYTES,
  MAX_ACCOUNT_RECORDS,
} from '@agentic-workstation/cloud-protocol/api'
import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import { accountOf } from '@agentic-workstation/cloud-protocol/node-account'
import { sealRecord } from '@agentic-workstation/cloud-protocol/node-seal'
import type { SigningPair } from '@agentic-workstation/cloud-protocol/node-signer'
import { signedHeaders } from '@agentic-workstation/cloud-protocol/node-signer'

import type { Bucket } from '../bucket.ts'
import type { Config } from '../config.ts'
import { DATABASE_FILE } from '../db.ts'
import type { Mailer } from '../mail.ts'
import { PARTS_DIR, accountDirOf } from '../part-files.ts'
import type { Cloud } from '../server.ts'
import { createCloud } from '../server.ts'

/**
 * Облако на настоящем HTTP для проверок: свой порт и своя папка базы на каждый тест, пределы
 * частоты - так широко, чтобы не мешали, пока тест не сузит нужный.
 */
export const TEST_CONFIG: Omit<Config, 'dataDir'> = {
  port: 0,
  build: 'test',
  trustProxy: false,
  readsPerMinute: 100_000,
  writesPerMinute: 100_000,
  accountRequestsPerMinute: 100_000,
  newAccountsPerDay: 100_000,
  maxBodyBytes: MAX_PUSH_BYTES,
  maxBodyMemoryBytes: 64 * 1024 * 1024,
  maxAccountRecords: MAX_ACCOUNT_RECORDS,
  maxAccountBytes: ACCOUNT_LIMIT_BYTES,
  coreReserveBytes: 0,
  pullPageBytes: PULL_PAGE_BYTES,
  maxPartBytes: MAX_PART_BYTES,
  minFreeDiskBytes: 0,
  maxWaitsPerAccount: 8,
  maxWaitsPerCaller: 16,
  maxWaits: 1000,
  headersTimeoutMs: 10_000,
  requestTimeoutMs: 30_000,
  maxNonces: 100_000,
  maxTrackedKeys: 100_000,
  mailKey: '',
  mailToLog: false,
  lettersPerHour: 1000,
  lettersPerEmailHour: 1000,
  lettersPerDay: 1000,
  wrongCodesPerDay: 1000,
  bucket: null,
  partsLocalDays: 0,
  pagesHost: 'pages.test',
  pageRoot: '',
  guestWordsPerMinute: 1000,
  guestWordsPerDay: 1000,
  pageWordsPerHour: 1000,
  reportsPerDay: 1000,
  reportLettersPerDay: 1000,
  pageFiles: 160,
  pageFilesPerCaller: 32,
  pageStallMs: 30_000,
  reportTo: 'owner@example.com',
}

/** Два компьютера с одним ключом аккаунта и чужой аккаунт. */
export const laptop = accountOf(Buffer.alloc(32, 1))
export const desktop = accountOf(Buffer.alloc(32, 1))
export const stranger = accountOf(Buffer.alloc(32, 2))

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const idOf = (n: number) => `record-${String(n).padStart(4, '0')}`

export const sealed = (account: CloudAccount, id: string, text: string): PushRecord['blob'] =>
  sealRecord(account.sealKey, id, text)

/** Новые записи с id от first: baseRev 0, текст - номер. */
export const fresh = (account: CloudAccount, first: number, count: number): PushRecord[] =>
  Array.from({ length: count }, (_, index) => {
    const id = idOf(first + index)

    return { id, baseRev: 0, blob: sealed(account, id, `card ${first + index}`) }
  })

export type Reply<T> = { status: number; json: T & { error?: string }; headers: Headers }

export type CallOptions = {
  signal?: AbortSignal
  /** Свои заголовки (X-Forwarded-For). */
  headers?: Record<string, string>
  /** Подписать для другого хоста, чем адрес облака. */
  host?: string
  /** Ключ устройства (ADR 0276); без него запрос - от прежней версии IDE. */
  device?: SigningPair
}

/** Ответ сырого запроса node:http. */
export type RawReply = { status: number; json: unknown; headers: IncomingHttpHeaders }

/** Ответ с байтами (GET /v1/part): тело как есть; JSON - только у отказа. */
export type BytesReply = {
  status: number
  bytes: Buffer
  json: { error?: string; message?: string } | null
  headers: Headers
}

/** Адрес части: id в запросе, ровно так же уходит в подпись. */
export const partPath = (id: string) => `/v1/part?id=${encodeURIComponent(id)}`

/**
 * Облако на тест: start поднимает, после теста гасится само. call - запрос fetch с подписью
 * аккаунта (null - без подписи), raw - запрос node:http, у которого заголовки уходят сразу, а
 * тело - когда скажет тест (или никогда): fetch так не умеет.
 */
export const useCloud = () => {
  const state = {
    cloud: undefined as Cloud | undefined,
    dataDir: '',
    base: '',
    host: '',
    /** Письма, ушедшие с последнего запуска: адрес, код и имя компьютера. */
    letters: [] as { to: string; code: string; from: string }[],
    /** Жалобы на страницы, ушедшие письмом. */
    reports: [] as { link: string; reason: string }[],
    /** Почта не работает: письмо не уходит. */
    mailFails: false,
    /** Часы сервера: проверка двигает их вперёд. */
    ahead: 0,
  }

  afterEach(async () => {
    await state.cloud?.close()
    state.cloud = undefined
    if (state.dataDir) rmSync(state.dataDir, { recursive: true, force: true })
  })

  const mailer: Mailer = {
    code: (to, code, from) => {
      if (state.mailFails) return Promise.reject(new Error('почта не отвечает'))

      state.letters.push({ to, code, from })

      return Promise.resolve()
    },
    report: (_to, link, reason) => {
      state.reports.push({ link, reason })

      return Promise.resolve()
    },
  }

  const start = async (patch: Partial<Config> = {}, bucket: Bucket | null = null) => {
    Object.assign(state, { letters: [], reports: [], mailFails: false, ahead: 0 })
    state.dataDir = mkdtempSync(join(tmpdir(), 'aw-cloud-'))
    state.cloud = createCloud(
      { ...TEST_CONFIG, dataDir: state.dataDir, ...patch },
      () => undefined,
      () => Date.now() + state.ahead,
      mailer,
      bucket,
    )
    state.base = `http://127.0.0.1:${await state.cloud.listen(0)}`
    state.host = new URL(state.base).host
  }

  const sign = (
    account: SigningPair,
    method: string,
    path: string,
    body: string | Buffer,
    host = '',
    device?: SigningPair,
  ) =>
    signedHeaders(
      account,
      { method, host: host || state.host, path, body },
      Date.now() + state.ahead,
      device,
    )

  const call = async <T = Record<string, unknown>>(
    account: SigningPair | null,
    method: string,
    path: string,
    body?: unknown,
    options: CallOptions = {},
  ): Promise<Reply<T>> => {
    const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)
    const response = await fetch(`${state.base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...options.headers,
        ...(account ? sign(account, method, path, text, options.host, options.device) : {}),
      },
      ...(method === 'GET' ? {} : { body: text }),
      ...(options.signal ? { signal: options.signal } : {}),
    })

    return {
      status: response.status,
      json: (await response.json()) as T & { error?: string },
      headers: response.headers,
    }
  }

  const raw = (method: string, path: string, headers: Record<string, string>) => {
    const request = httpRequest(`${state.base}${path}`, { method, headers })
    const reply = new Promise<RawReply>((resolve, reject) => {
      request.on('response', (response) => {
        const chunks: Buffer[] = []

        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json: unknown

          // Свой ответ сервера Node (408 по сроку) - не JSON: тогда тело - строкой.
          try {
            json = JSON.parse(text) as unknown
          } catch {
            json = text
          }

          resolve({ status: response.statusCode ?? 0, json, headers: response.headers })
        })
      })
      request.on('error', reject)
    })

    request.flushHeaders()

    return { request, reply }
  }

  /** Число из базы - прямо из файла, мимо сервера; нет строки - -1. */
  const fromDb = (sql: string, ...params: SQLInputValue[]): number => {
    const db = new DatabaseSync(join(state.dataDir, DATABASE_FILE))

    try {
      return Number(db.prepare(sql).get(...params)?.['n'] ?? -1)
    } finally {
      db.close()
    }
  }

  /** Положить часть: тело - байты как есть, подпись - по ним же. */
  const putPart = async (
    account: CloudAccount | null,
    id: string,
    bytes: Buffer,
    options: CallOptions = {},
  ): Promise<Reply<PutPartResponse>> => {
    const path = partPath(id)
    const response = await fetch(`${state.base}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/octet-stream',
        ...options.headers,
        ...(account ? sign(account, 'POST', path, bytes, options.host) : {}),
      },
      body: new Uint8Array(bytes),
    })

    return {
      status: response.status,
      json: (await response.json()) as PutPartResponse & { error?: string },
      headers: response.headers,
    }
  }

  const getPart = async (
    account: CloudAccount | null,
    id: string,
    options: CallOptions = {},
  ): Promise<BytesReply> => {
    const path = partPath(id)
    const response = await fetch(`${state.base}${path}`, {
      headers: {
        ...options.headers,
        ...(account ? sign(account, 'GET', path, '', options.host) : {}),
      },
    })
    const bytes = Buffer.from(await response.arrayBuffer())
    const isJson = response.headers.get('content-type')?.startsWith('application/json') ?? false

    return {
      status: response.status,
      bytes,
      json: isJson ? (JSON.parse(bytes.toString('utf8')) as BytesReply['json']) : null,
      headers: response.headers,
    }
  }

  /** Файлы в папке частей (и временные) путями от неё, по порядку; папки нет - пусто. */
  const partFiles = (): string[] => {
    const root = join(state.dataDir, PARTS_DIR)

    if (!existsSync(root)) return []

    return readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => relative(root, join(entry.parentPath, entry.name)))
      .sort()
  }

  return {
    state,
    start,
    call,
    raw,
    fromDb,
    sign,
    putPart,
    getPart,
    partFiles,
    sweep: () => state.cloud?.sweep() ?? 0,
    mirror: () => state.cloud?.mirror(),
    accountCount: () => fromDb('SELECT COUNT(*) AS n FROM accounts'),
    /** Сколько места частей числится за аккаунтом в базе. */
    partBytesOf: (account: CloudAccount) =>
      fromDb('SELECT part_bytes AS n FROM accounts WHERE key = ?', account.publicKey),
    /** Путь файла части аккаунта от папки частей - как его вернёт partFiles. */
    partFileOf: (account: CloudAccount, id: string) => join(accountDirOf(account.publicKey), id),
    deleteParts: (account: CloudAccount, ids: string[], options?: CallOptions) =>
      call<DeletePartsResponse>(account, 'POST', '/v1/parts/delete', { ids }, options),
    push: (account: CloudAccount, records: PushRecord[], options?: CallOptions) =>
      call<PushResponse>(account, 'POST', '/v1/push', { records }, options),
    pull: (account: CloudAccount, query: string, options?: CallOptions) =>
      call<PullResponse>(account, 'GET', `/v1/pull${query}`, undefined, options),
    get base() {
      return state.base
    },
    get host() {
      return state.host
    },
  }
}
