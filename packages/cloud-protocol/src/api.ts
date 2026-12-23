import { z } from 'zod'

import type { PairRequest } from './account-api.ts'

/**
 * API облака IDE (ADR 0102): сервер хранит записи аккаунта шифром и ничего в них не читает.
 * Запись - id и непрозрачный blob; версия (rev) - счётчик аккаунта, растёт с каждой принятой
 * записью. Запись принимается, только если IDE правила ту версию, что лежит на сервере
 * (baseRev): иначе IDE сначала забирает свежую, сливает у себя и шлёт снова.
 */

/** Адрес облака по умолчанию; IDE и проверки могут подставить свой. */
export const CLOUD_URL = 'https://agentic-workstation-cloud.mzpizote.com'

/** id записи выбирает IDE: случайный, без смысла для сервера. */
export const RECORD_ID = /^[A-Za-z0-9_-]{8,64}$/

/** Потолок одной записи шифром (base64url): карточка с длинным описанием влезает с запасом. */
export const MAX_BLOB_LENGTH = 96 * 1024

/** Сколько записей уходит одним запросом. */
export const MAX_PUSH_RECORDS = 200

/** Потолок тела запроса записи: IDE режет пачку и по числу, и по размеру. */
export const MAX_PUSH_BYTES = 4 * 1024 * 1024

/** Сколько записей отдаёт одна страница забора. */
export const PULL_PAGE = 500

/**
 * Сколько знаков шифра отдаёт одна страница забора: 500 записей по 96 КиБ - это 48 МиБ в
 * памяти сервера и в одном ответе. Страница режется по этому числу (но хотя бы одна запись),
 * остальное - следующей страницей с more.
 */
export const PULL_PAGE_BYTES = 4 * 1024 * 1024

/** Дольше этого сервер не держит забор без перемен (секунды). */
export const MAX_WAIT_SECONDS = 25

/** Потолок записей одного аккаунта: защищает сервер от бесконечного роста. */
export const MAX_ACCOUNT_RECORDS = 50_000

/**
 * Файлы комментариев трекера (ADR 0236) лежат в облаке частями отдельно от записей: запись
 * держит до 96 КиБ, а скриншот - мегабайты. Часть - байты шифром ключа аккаунта под id
 * `<id файла>.<номер части>`; сервер видит только id и размер. Записи ссылаются на файл, части
 * качаются, только когда файл открывают.
 */

/** id части: id файла (случайный, как у записи) и номер части с нуля через точку. */
export const PART_ID = /^[A-Za-z0-9_-]{8,64}\.\d{1,5}$/

/**
 * Сколько байт файла идёт в одну часть. Сервер ждёт тело запроса целиком не дольше 30 секунд, и
 * часть в 1 МиБ успевает и на канале около 0,3 Мбит/с (раздача с телефона, отель), а оборванная
 * отправка продолжается со следующей части, а не с начала файла. Часть шифром (плюс 29 байт)
 * меньше потолка тела запроса - сервер принимает её тем же путём, что пачку записей.
 */
export const FILE_PART_BYTES = 1024 * 1024

/** Потолок части шифром: байты файла, версия, nonce и метка. */
export const MAX_PART_BYTES = FILE_PART_BYTES + 29

/** Потолок одного файла комментария: скриншот, запись экрана на минуту, документ. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024

/**
 * Чьё место занимает часть: файл комментария или артефакт. Содержимого сервер не читает - вид
 * называет сама IDE, и нужен он только, чтобы показать человеку, на что ушло место.
 */
export const PART_POOLS = ['files', 'artifacts'] as const

export type PartPool = (typeof PART_POOLS)[number]

/** Сколько частей удаляет один запрос. */
export const MAX_DELETE_PARTS = 500

/** Удалить части: тело `POST /v1/parts/delete`. Нет такой части - не ошибка. */
export const deletePartsSchema = z.object({
  ids: z.array(z.string().regex(PART_ID)).min(1).max(MAX_DELETE_PARTS),
})

export type DeletePartsRequest = z.infer<typeof deletePartsSchema>

/** Часть принята (`POST /v1/part?id=`): её id и размер шифра на сервере. */
export type PutPartResponse = { id: string; size: number }

/** Сколько частей из запроса было и ушло. */
export type DeletePartsResponse = { deleted: number }

const BLOB = /^[A-Za-z0-9_-]+$/

export const pushRecordSchema = z.object({
  id: z.string().regex(RECORD_ID),
  baseRev: z.number().int().min(0),
  blob: z.string().min(1).max(MAX_BLOB_LENGTH).regex(BLOB),
})

export const pushRequestSchema = z.object({
  records: z.array(pushRecordSchema).min(1).max(MAX_PUSH_RECORDS),
})

export type PushRecord = z.infer<typeof pushRecordSchema>
export type PushRequest = z.infer<typeof pushRequestSchema>

/**
 * Итог записи: принята с новой версией или отказ - на сервере уже другая версия (current),
 * её надо забрать и слить.
 */
export type PushResult =
  { id: string; ok: true; rev: number } | { id: string; ok: false; current: number }

export type PushResponse = { rev: number; results: PushResult[] }

export type PulledRecord = { id: string; rev: number; blob: string }

/** Страница забора: записи с версией больше since по порядку; more - есть ещё страница. */
export type PullResponse = {
  rev: number
  records: PulledRecord[]
  more: boolean
  /** Новый компьютер просит ключ аккаунта (ADR 0276); у прежнего сервера поля нет. */
  pairing?: PairRequest | null
  /** Что IDE пришлёт в следующем заборе (`pairing=`), чтобы её разбудили только новостью. */
  pairingStamp?: string
  /**
   * Счётчик комментариев к публичным страницам аккаунта (ADR 0279): вырос - ветки перечитывают.
   * Приходит, только если IDE назвала свой (`pages=`).
   */
  pagesRevision?: number
}

/** Сведения сервера: проверка, что адрес - наше облако, и версия протокола. */
export type CloudInfo = { service: 'agentic-workstation-cloud'; protocol: 1 }

/**
 * Коды отказа. account-full (507) - место аккаунта кончилось, повтор той же пачки не поможет;
 * server-full (507) - кончился диск сервера, это не вина аккаунта, повторить позже; server -
 * 500 при сбое и 503, когда сервер перегружен (повторить позже). records-full (507) - записей больше
 * MAX_ACCOUNT_RECORDS: чистка файлов от этого не помогает.
 */
export type CloudErrorCode =
  | 'bad-request'
  | 'unsigned'
  | 'bad-signature'
  | 'not-found'
  | 'method-not-allowed'
  | 'too-large'
  | 'account-full'
  | 'records-full'
  | 'server-full'
  | 'rate-limited'
  | 'server'
  // Аккаунт по почте (ADR 0276): вход устарел; у почты другой аккаунт; компьютер убрали из списка;
  // аккаунту нужен ключ устройства, а его нет или он незнаком; аккаунт удалён - навсегда.
  | 'signed-out'
  | 'email-taken'
  | 'device-removed'
  | 'device-unknown'
  | 'account-deleted'
  // Публичная страница открыта из другого аккаунта (ADR 0279): закрыть её может только он.
  | 'other-account'

/** Ошибка API: код для IDE и слова для журнала. */
export type CloudError = { error: CloudErrorCode; message: string }
