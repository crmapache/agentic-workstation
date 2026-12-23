import type { CloudError, CloudErrorCode } from '@agentic-workstation/cloud-protocol/api'

import type { Take } from './rate-limit.ts'

/**
 * Ответ сервера: статус, тело и, если нужно, свои заголовки. Тело - JSON или байты как есть:
 * часть файла (ADR 0236) уходит шифром без обёртки, base64 в JSON раздул бы её на треть.
 */
export type CloudResponse = { status: number; headers?: Record<string, string> } & (
  { json: unknown } | { bytes: Buffer }
)

const STATUS: Record<CloudErrorCode, number> = {
  'bad-request': 400,
  unsigned: 401,
  'bad-signature': 401,
  'not-found': 404,
  'method-not-allowed': 405,
  'too-large': 413,
  'rate-limited': 429,
  server: 500,
  'signed-out': 401,
  'email-taken': 409,
  'device-removed': 403,
  'device-unknown': 403,
  // Gone: аккаунт удалён навсегда, повтор ничего не изменит.
  'account-deleted': 410,
  'other-account': 409,
  'records-full': 507,
  // Insufficient Storage: место аккаунта кончилось, повтор той же пачки не поможет.
  'account-full': 507,
  // Тот же статус, но кончился диск сервера - не вина аккаунта; IDE различает по коду.
  'server-full': 507,
}

/** Перегрузка - тот же код server, но 503: временно, повторить позже. */
const BUSY = 503

/** Отказ протокола: код и слова для журнала IDE, статус HTTP - по коду (или свой, как 503). */
export const failure = (
  error: CloudErrorCode,
  message: string,
  status: number = STATUS[error],
): CloudResponse => ({ status, json: { error, message } satisfies CloudError })

/** Удачный ответ: тип тела называет маршрут, чтобы разошедшийся с протоколом не собрался. */
export const ok = <T extends object>(json: T): CloudResponse => ({ status: 200, json })

/** Байты части файла: 200 с телом как есть. */
export const octets = (bytes: Buffer): CloudResponse => ({ status: 200, bytes })

/** Сервер перегружен (память, таблицы пределов): 503 с кодом server. */
export const busy = (): CloudResponse => failure('server', 'The server is busy, try later.', BUSY)

/** Отказ запроса целиком изнутри обработки: код протокола, слова для журнала IDE, статус. */
export class Refusal extends Error {
  readonly code: CloudErrorCode
  readonly status: number | undefined

  constructor(code: CloudErrorCode, message: string, status?: number) {
    super(message)
    this.code = code
    this.status = status
  }

  get reply(): CloudResponse {
    return failure(this.code, this.message, this.status)
  }
}

/** Отказ по пределу частоты: свой предел кончился - 429, таблица пределов полна - 503. */
export const limitRefusal = (take: Exclude<Take, 'ok'>, message: string): Refusal =>
  take === 'limited'
    ? new Refusal('rate-limited', message)
    : new Refusal('server', 'The server is busy, try later.', BUSY)
