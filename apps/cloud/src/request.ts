import type { IncomingHttpHeaders } from 'node:http'

import type { z } from 'zod'

import type { Signer } from './auth.ts'
import type { CloudResponse } from './replies.ts'
import { Refusal } from './replies.ts'

/** Голова запроса - всё, что известно до чтения тела. */
export type CloudHead = {
  method: string
  /** Путь с запросом ровно как пришёл: его подписывает IDE. */
  url: string
  path: string
  query: URLSearchParams
  /** Заголовок Host: его подписывает IDE (cloud-protocol/signing). */
  host: string
  headers: IncomingHttpHeaders
  /** Корзина адреса звонящего (callers.ts); ANONYMOUS - честно не сказать. */
  caller: string
  /** Сколько тела обещают заголовки (body.ts). */
  body: number | 'unknown'
  /** Отмена: клиент ушёл или сервер гаснет - ответ отдавать уже некому. */
  signal: AbortSignal
}

/** Ответ или null - клиента уже нет, отвечать некому. */
export type Reply = CloudResponse | null

/** Обработчик маршрута: голова, прочитанное тело и тот, кто подписал запрос. */
export type Handler = (head: CloudHead, body: Buffer, signer: Signer) => Reply | Promise<Reply>

/**
 * Тело JSON по схеме протокола. Не JSON или не по схеме - отказ bad-request с местом первой
 * ошибки: IDE со сломанной пачкой видит в журнале, какое поле не так.
 */
export const bodyOf = <T>(schema: z.ZodType<T>, body: Buffer): T => {
  let json: unknown

  try {
    json = JSON.parse(body.toString('utf8')) as unknown
  } catch {
    throw new Refusal('bad-request', 'The body must be JSON.')
  }

  const parsed = schema.safeParse(json)

  if (parsed.success) return parsed.data

  const issue = parsed.error.issues[0]
  const where = issue?.path.map(String).join('.') || 'body'

  throw new Refusal('bad-request', `${where}: ${issue?.message ?? 'invalid'}`)
}
