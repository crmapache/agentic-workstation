import { z } from 'zod'

import { PUBLIC_KEY } from './signing.ts'

/**
 * Аккаунт облака по почте (ADR 0276): почта открывает аккаунт, ключ аккаунта - данные. Сервер знает
 * адрес почты, открытый ключ аккаунта и список компьютеров; ключа шифра он не получает никогда -
 * новому компьютеру его передаёт другой компьютер (pairing) или человек (ключ восстановления).
 */

/** Место одного аккаунта: записи, файлы, артефакты и всё служебное вместе. */
export const ACCOUNT_LIMIT_BYTES = 500 * 1024 * 1024

/**
 * Часть места, которую не занять файлами и артефактами: доски, хранилище и настройки
 * синхронизируются и тогда, когда для нового артефакта места уже нет.
 */
export const CORE_RESERVE_BYTES = 32 * 1024 * 1024

/** Сколько живёт код из письма. */
export const CODE_LIFE_MS = 10 * 60_000

/** Сколько раз можно ошибиться в одном коде. */
export const CODE_TRIES = 5

/** Раньше этого новый код на тот же адрес не попросить. */
export const CODE_AGAIN_MS = 45_000

/** Сколько живёт вход (после верного кода) до того, как компьютер закончит подключение. */
export const SESSION_LIFE_MS = 30 * 60_000

/** Сколько ждёт ответа другой компьютер. */
export const PAIRING_LIFE_MS = 10 * 60_000

/** Адрес почты: одна @, точка в домене, без пробелов; длина - предел почтовых серверов. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Почта одной строкой: регистр и пробелы вокруг не важны - иначе у человека вышло бы два аккаунта. */
export const emailSchema = z.string().trim().toLowerCase().max(254).regex(EMAIL)

/** Что за компьютер: имя видит только сам человек - в списке, в письме и в вопросе о доступе. */
export const deviceInfoSchema = z.object({
  name: z.string().trim().min(1).max(80),
  platform: z.enum(['mac', 'windows', 'linux']),
  /** Версия IDE. */
  app: z.string().max(32),
})

export type DeviceInfo = z.infer<typeof deviceInfoSchema>

const key = z.string().regex(PUBLIC_KEY)
/** Случайный id или жетон сервера. */
const token = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/)
/** 32 случайных байта: разовое число или обязательство передачи ключа. */
const bytes32 = z.string().regex(/^[A-Za-z0-9_-]{43}$/)

/** Прислать код на почту: `POST /v1/sign-in/code`, подпись - ключом устройства. */
export const signInCodeSchema = z.object({ email: emailSchema, device: deviceInfoSchema })

/**
 * Ответ один и тот же, есть у адреса аккаунт или нет: по нему не узнать, кто пользуется IDE.
 */
export type SignInCodeResponse = { ok: true; expiresIn: number; againIn: number }

/** Проверить код: `POST /v1/sign-in/check`, подпись - тем же ключом устройства. */
export const signInCheckSchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/),
})

/**
 * Верный код открывает вход: session - жетон этого компьютера, account - открытый ключ аккаунта
 * этой почты или null, если почта новая.
 */
export type SignInCheckResponse =
  { ok: true; session: string; account: string | null } | { ok: false; triesLeft: number }

/**
 * Привязать почту к ключу аккаунта: `POST /v1/account/claim`. Подпись - ключом аккаунта и ключом
 * устройства: почта подтверждена входом, ключ - подписью. Компьютер встаёт в список.
 */
export const claimSchema = z.object({ session: token, device: deviceInfoSchema })

/** Компьютер появился или обновился: `POST /v1/devices/hello`. */
export const deviceHelloSchema = z.object({ device: deviceInfoSchema })

/** Убрать компьютер: `POST /v1/devices/remove`; key null - прежние версии IDE без ключа устройства. */
export const deviceRemoveSchema = z.object({ key: key.nullable() })

export type AccountDevice = DeviceInfo & {
  key: string
  addedAt: number
  seenAt: number
  /** Компьютер, который спросил. */
  isHere: boolean
}

/** Занятое место по видам; считает сервер теми же байтами, что хранит. */
export type AccountUsage = {
  limit: number
  /** Записи: доски, хранилище, настройки. */
  records: number
  /** Файлы комментариев. */
  files: number
  /** Артефакты: версии, картинки, публичные копии. */
  artifacts: number
  /** Обещано файлам, которые сейчас загружаются. */
  reserved: number
}

/** Аккаунт глазами его компьютера: `GET /v1/account`. */
export type AccountInfo = {
  email: string | null
  devices: AccountDevice[]
  /** Когда последний раз приходил компьютер с прежней версией IDE; null - таких нет. */
  olderSeenAt: number | null
  usage: AccountUsage
}

/* --- Передача ключа новому компьютеру --- */

/**
 * Попросить ключ у другого компьютера: `POST /v1/pair`. commitment - обязательство: отпечаток
 * открытого ключа и числа нового компьютера. Сами они откроются, только когда другой компьютер
 * уже показал свои: сервер посередине не подберёт ключ, при котором числа на экранах совпадут.
 */
export const pairStartSchema = z.object({
  session: token,
  commitment: bytes32,
  device: deviceInfoSchema,
})

export type PairStartResponse = { id: string; expiresIn: number }

/** Открыть обязательство: `POST /v1/pair/reveal` - новый компьютер, после ответа другого. */
export const pairRevealSchema = z.object({ id: token, key: bytes32, nonce: bytes32 })

/** Ответить на просьбу: `POST /v1/pair/offer` - компьютер аккаунта показывает свой ключ и число. */
export const pairOfferSchema = z.object({ id: token, key: bytes32, nonce: bytes32 })

/** Решение человека: `POST /v1/pair/answer` - ключ аккаунта шифром для нового компьютера или отказ. */
export const pairAnswerSchema = z.object({
  id: token,
  sealed: z
    .string()
    .regex(/^[A-Za-z0-9_-]{40,200}$/)
    .nullable(),
})

/** Открытый ключ и число одной стороны. */
export type PairHalf = { key: string; nonce: string }

/** Как идёт передача, глазами нового компьютера: `GET /v1/pair?id=&wait=`. */
export type PairStatus =
  | { state: 'waiting' }
  | { state: 'offered'; offer: PairHalf & { from: string } }
  | { state: 'allowed'; sealed: string }
  | { state: 'denied' }
  | { state: 'expired' }

/** Просьба нового компьютера глазами аккаунта: приезжает вместе с забором записей. */
export type PairRequest = {
  id: string
  device: DeviceInfo
  /** Ключ нового компьютера, которым он подписывает запросы. */
  key: string
  commitment: string
  /** Кто из компьютеров аккаунта уже ответил: второй раз не спрашиваем. */
  offeredBy: string | null
  /** Открытое обязательство; null - новый компьютер его ещё не открыл. */
  revealed: PairHalf | null
  expiresAt: number
}

/* --- Место под файл --- */

/** Занять место под файл целиком до первой части: `POST /v1/reserve`. */
export const reserveSchema = z.object({
  /** id файла: части - `<id>.<номер>`. */
  file: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  /** Сколько байт шифра будет во всех частях. */
  bytes: z
    .number()
    .int()
    .min(1)
    .max(200 * 1024 * 1024),
})

/** held - сколько байт частей этого файла уже лежит: с них и продолжать. */
export type ReserveResponse = { ok: true; expiresIn: number; held: number }

/** Сколько ждёт недогруженный файл, прежде чем его место вернётся. */
export const RESERVE_LIFE_MS = 60 * 60_000
