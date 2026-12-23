import { fileURLToPath } from 'node:url'

import {
  CORE_RESERVE_BYTES,
  ACCOUNT_LIMIT_BYTES,
} from '@agentic-workstation/cloud-protocol/account-api'
import {
  MAX_PART_BYTES,
  MAX_PUSH_BYTES,
  PULL_PAGE_BYTES,
  MAX_ACCOUNT_RECORDS,
} from '@agentic-workstation/cloud-protocol/api'
import { PAGES_URL } from '@agentic-workstation/cloud-protocol/pages-api'

import type { BucketConfig } from './bucket.ts'

/**
 * Всё, что крутится без правки кода. Пределы протокола (тело записи и части файла, записей и места
 * на аккаунт, страница забора) берутся из пакета протокола: IDE режет пачки и файлы по тем же
 * числам, и сервер строже них отказывал бы исправной IDE. В Config они лежат, чтобы проверки
 * могли их сузить.
 */

/** Порт облака локально и в контейнере (записан в ~/.claude/ports.md). */
export const DEFAULT_PORT = 4464

export type Config = {
  port: number
  /** Метка сборки от скрипта выкладки: по ней видно в /v1/info, что выложено. */
  build: string
  /** Папка базы SQLite: в контейнере - том. */
  dataDir: string
  /** Верить X-Forwarded-For от ближнего собеседника из своей сети: за прокси Coolify. */
  trustProxy: boolean
  /** Запросов в минуту с одного адреса: чтение и запись отдельно. */
  readsPerMinute: number
  writesPerMinute: number
  /** Подписанных запросов в минуту на один аккаунт со всех его компьютеров. */
  accountRequestsPerMinute: number
  /** Новых аккаунтов в сутки с одного адреса: ключи бесплатны, место на диске - нет. */
  newAccountsPerDay: number
  /** Потолок тела записи (POST /v1/push) и самого большого тела вообще. */
  maxBodyBytes: number
  /** Потолок тела части файла (POST /v1/part, ADR 0236): часть шифром целиком. */
  maxPartBytes: number
  /** Потолок тел запросов в памяти разом: сверх него запрос с телом получает 503 до чтения. */
  maxBodyMemoryBytes: number
  /** Потолок записей одного аккаунта. */
  maxAccountRecords: number
  /** Место одного аккаунта: записи, файлы и артефакты вместе (ADR 0276). */
  maxAccountBytes: number
  /** Сколько из него всегда держится за записями. */
  coreReserveBytes: number
  /** Сколько знаков шифра в одной странице забора. */
  pullPageBytes: number
  /** Сколько места должно остаться на диске базы, чтобы принять запись; меньше - 507. */
  minFreeDiskBytes: number
  /** Сколько заборов одного аккаунта может ждать перемен разом; лишние отвечают сразу. */
  maxWaitsPerAccount: number
  /** Сколько заборов с одного адреса может ждать разом: ключей с адреса можно завести много. */
  maxWaitsPerCaller: number
  /** Сколько заборов всего может ждать разом: ожидание держит соединение и таймер. */
  maxWaits: number
  /** За сколько звонящий должен прислать заголовки целиком. */
  headersTimeoutMs: number
  /**
   * За сколько звонящий должен прислать запрос целиком (с телом). Ожидание забора сюда не
   * входит: GET без тела получен целиком сразу, а держит его уже сервер.
   */
  requestTimeoutMs: number
  /** Сколько разовых чисел подписей помнить разом; больше - 503 до смены поколения. */
  maxNonces: number
  /** Ключ Courier: письма с кодом входа. Пусто - письма не уходят (mailToLog решает, что тогда). */
  mailKey: string
  /** Без ключа почты писать код в журнал: только разработка. Иначе вход отвечает отказом. */
  mailToLog: boolean
  /** Пределы входа по почте (sign-in.ts). */
  lettersPerHour: number
  lettersPerEmailHour: number
  lettersPerDay: number
  wrongCodesPerDay: number
  /** Бакет для копии частей (bucket.ts); null - части только на диске сервера. */
  bucket: BucketConfig | null
  /** Сколько дней скопированная часть лежит ещё и на диске сервера; 0 - всегда. */
  partsLocalDays: number
  /** Домен публичных страниц (ADR 0279): по нему запрос уходит гостю, а не в API. */
  pagesHost: string
  /** Папка собранной страницы кита (site.html и assets/). */
  pageRoot: string
  /** Комментариев и жалоб с одного адреса. */
  guestWordsPerMinute: number
  guestWordsPerDay: number
  /** Комментариев на одну страницу в час со всех адресов: защита от рассылки с тысячи адресов. */
  pageWordsPerHour: number
  reportsPerDay: number
  /** Писем о жалобах в сутки на всё облако: ящик тот же, из которого уходят коды входа. */
  reportLettersPerDay: number
  /** Файлов страниц, которые отдаются разом: всего и на один адрес; остальные ждут очереди. */
  pageFiles: number
  pageFilesPerCaller: number
  /** Сколько ждать гостя, который перестал забирать ответ, и сколько - своей очереди. */
  pageStallMs: number
  /** Кому приходит жалоба на страницу; пусто - только строка в журнале. */
  reportTo: string
  /** Сколько ключей (адресов, аккаунтов) помнит каждый предел частоты; больше - 503. */
  maxTrackedKeys: number
}

const numberFrom = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value)

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

/** Бакет - только когда названо всё: половина настроек - опечатка, и о ней лучше узнать при запуске. */
const bucketFrom = (env: NodeJS.ProcessEnv): BucketConfig | null => {
  const names = ['ENDPOINT', 'REGION', 'BUCKET', 'KEY_ID', 'APP_KEY'] as const
  const values = names.map((name) => env[`CLOUD_B2_${name}`] ?? '')

  if (values.every((value) => value === '')) return null

  const missing = names.filter((_, index) => values[index] === '')

  if (missing.length > 0) throw new Error(`нет переменных бакета: ${missing.join(', ')}`)

  const [endpoint = '', region = '', bucket = '', keyId = '', appKey = ''] = values

  return { endpoint, region, bucket, keyId, appKey }
}

const MIB = 1024 * 1024

export const configFromEnv = (env: NodeJS.ProcessEnv): Config => ({
  port: numberFrom(env['PORT'], DEFAULT_PORT),
  build: env['CLOUD_BUILD'] ?? 'dev',
  dataDir: env['CLOUD_DATA_DIR'] ?? '/data',
  trustProxy: env['CLOUD_TRUST_PROXY'] === '1',
  // Забор ждёт перемен до 25 секунд и сразу встаёт снова, а первая сверка большого аккаунта -
  // сотни страниц подряд: чтению нужен запас шире, чем у магазина.
  readsPerMinute: numberFrom(env['CLOUD_READS_PER_MINUTE'], 600),
  writesPerMinute: numberFrom(env['CLOUD_WRITES_PER_MINUTE'], 120),
  accountRequestsPerMinute: numberFrom(env['CLOUD_ACCOUNT_REQUESTS_PER_MINUTE'], 600),
  newAccountsPerDay: numberFrom(env['CLOUD_NEW_ACCOUNTS_PER_DAY'], 20),
  maxBodyBytes: MAX_PUSH_BYTES,
  // Шестнадцать пачек по 4 МиБ разом: исправной IDE хватает с запасом, память сервера цела.
  maxBodyMemoryBytes: 64 * MIB,
  maxAccountRecords: MAX_ACCOUNT_RECORDS,
  maxAccountBytes: ACCOUNT_LIMIT_BYTES,
  coreReserveBytes: CORE_RESERVE_BYTES,
  pullPageBytes: PULL_PAGE_BYTES,
  maxPartBytes: MAX_PART_BYTES,
  // SQLite на полном диске падает посреди записи (WAL, контрольные точки) - отказываем раньше.
  minFreeDiskBytes: numberFrom(env['CLOUD_MIN_FREE_DISK_BYTES'], 2 * 1024 * MIB),
  maxWaitsPerAccount: 8,
  maxWaitsPerCaller: 16,
  maxWaits: 5000,
  headersTimeoutMs: 10_000,
  requestTimeoutMs: 30_000,
  // Число - до 64 знаков: потолок держит книгу в паре десятков мегабайт.
  maxNonces: 200_000,
  maxTrackedKeys: 200_000,
  bucket: bucketFrom(env),
  partsLocalDays: numberFrom(env['CLOUD_PARTS_LOCAL_DAYS'], 0),
  pagesHost: env['CLOUD_PAGES_HOST'] ?? new URL(PAGES_URL).host,
  pageRoot: env['CLOUD_PAGE_ROOT'] ?? fileURLToPath(new URL('../page', import.meta.url)),
  guestWordsPerMinute: numberFrom(env['CLOUD_GUEST_WORDS_PER_MINUTE'], 12),
  guestWordsPerDay: numberFrom(env['CLOUD_GUEST_WORDS_PER_DAY'], 300),
  pageWordsPerHour: numberFrom(env['CLOUD_PAGE_WORDS_PER_HOUR'], 400),
  reportsPerDay: numberFrom(env['CLOUD_REPORTS_PER_DAY'], 10),
  reportLettersPerDay: numberFrom(env['CLOUD_REPORT_LETTERS_PER_DAY'], 20),
  pageFiles: 160,
  pageFilesPerCaller: 32,
  pageStallMs: 30_000,
  reportTo: env['CLOUD_REPORT_TO'] ?? '',
  mailKey: env['CLOUD_COURIER_KEY'] ?? '',
  mailToLog: env['CLOUD_MAIL_LOG'] === '1',
  lettersPerHour: numberFrom(env['CLOUD_LETTERS_PER_HOUR'], 6),
  lettersPerEmailHour: numberFrom(env['CLOUD_LETTERS_PER_EMAIL_HOUR'], 20),
  // У обычного ящика Gmail предел - 500 писем в сутки на всё, что он шлёт.
  lettersPerDay: numberFrom(env['CLOUD_LETTERS_PER_DAY'], 400),
  wrongCodesPerDay: numberFrom(env['CLOUD_WRONG_CODES_PER_DAY'], 40),
})
