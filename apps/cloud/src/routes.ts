import { MAX_WAIT_SECONDS, pushRequestSchema } from '@agentic-workstation/cloud-protocol/api'

import type { SignatureDesk, SignatureRefusal } from './auth.ts'
import { createPartRoutes, DELETE_BODY_BYTES } from './part-routes.ts'
import type { Parts } from './parts.ts'
import type { Take } from './rate-limit.ts'
import type { Records } from './records.ts'
import type { CloudResponse } from './replies.ts'
import { ok, busy, failure, Refusal, limitRefusal } from './replies.ts'
import type { Reply, Handler, CloudHead } from './request.ts'
import { bodyOf } from './request.ts'
import type { Waiters } from './waiters.ts'

/**
 * Решение до чтения тела: отказ сразу или «читай тело» - сколько места под него занять в памяти,
 * сколько тела этот маршрут принимает и что сделать с прочитанным.
 */
export type Admission =
  | { kind: 'refuse'; reply: CloudResponse }
  | { kind: 'read'; reserve: number; limit: number; run: (body: Buffer) => Promise<Reply> }

/** Маршрут одного метода адреса. */
type Route = {
  handler: Handler
  /** Пишет ли он на диск (тогда нужен запас места). */
  writes: boolean
  /** Потолок тела: у каждого свой - пачка записей, часть файла, список id. */
  maxBody: number
  /** Своя проверка по голове до чтения тела (id части в адресе). */
  check?: (head: CloudHead) => CloudResponse | null
}

export type RouteDeps = {
  records: Records
  parts: Parts
  signatures: SignatureDesk
  waiters: Waiters
  /** Потолок тела пачки записей. */
  maxBodyBytes: number
  /** Потолок тела части файла. */
  maxPartBytes: number
  /** Предел частоты с адреса звонящего: чтение и запись отдельно. */
  fromCaller: (caller: string, method: string) => Take
  /** Предел частоты на аккаунт со всех его компьютеров. */
  forAccount: (key: string) => Take
  /** Можно ли с этого адреса завести ещё один аккаунт. */
  newAccount: (caller: string) => Take
  /** Хватает ли места на диске базы, чтобы принять запись. */
  hasRoom: () => boolean
  log: (line: string) => void
}

/**
 * Целое из параметра запроса: нет параметра - fallback; не целое из [0, max] - null. Не
 * подрезаем молча: IDE со сломанным счётчиком должна узнать об этом отказом, а не странной
 * страницей.
 */
const intParam = (
  query: URLSearchParams,
  name: string,
  max: number,
  fallback: number,
): number | null => {
  const value = query.get(name)

  if (value === null) return fallback
  if (!/^\d{1,16}$/.test(value)) return null

  const parsed = Number(value)

  return parsed <= max ? parsed : null
}

const signatureFailure = (refusal: SignatureRefusal): CloudResponse =>
  refusal.error === 'overloaded'
    ? busy()
    : failure(refusal.error, 'Sign the request with the account key.')

/**
 * Маршруты облака: только подписанные. Подпись и есть аккаунт - отдельного входа нет, и чужие
 * записи и части не адресовать: ключ аккаунта в запросе - всегда ключ подписавшего.
 *
 * Всё, что видно по заголовкам, решается до чтения тела: адрес и метод, тело у GET, заявленная
 * длина (потолок у каждого маршрута свой), форма и свежесть подписи, повтор разового числа, id
 * части в адресе, место на диске. Тело читает и держит в памяти только запрос, у которого есть
 * шанс пройти.
 */
export const createRoutes = (deps: RouteDeps): ((head: CloudHead) => Admission) => {
  const push: Handler = (head, body, signer) => {
    const { records } = bodyOf(pushRequestSchema, body)

    try {
      const { response, created } = deps.records.push(signer.key, records, () => {
        const take = deps.newAccount(head.caller)

        if (take !== 'ok')
          throw limitRefusal(take, 'Too many new accounts from this address, try later.')
      })

      if (created) deps.log(`новый аккаунт ${signer.id}`)
      if (response.results.some((result) => result.ok)) deps.waiters.wake(signer.key)

      return ok(response)
    } catch (error) {
      if (error instanceof Refusal && error.code === 'account-full')
        deps.log(`аккаунт ${signer.id} полон: ${error.message}`)

      throw error
    }
  }

  const pull: Handler = async (head, _body, signer) => {
    const since = intParam(head.query, 'since', Number.MAX_SAFE_INTEGER, 0)
    const wait = intParam(head.query, 'wait', MAX_WAIT_SECONDS, 0)

    if (since === null || wait === null) {
      return failure(
        'bad-request',
        `since is a whole number from 0, wait - a whole number of seconds from 0 to ${MAX_WAIT_SECONDS}.`,
      )
    }

    const page = deps.records.pull(signer.key, since)

    // IDE впереди сервера (база поднята из бэкапа) - ждать нечего: пусть сразу увидит меньшую
    // версию и заберёт всё заново.
    if (page.records.length > 0 || wait === 0 || since > page.rev) return ok(page)

    const woken = deps.waiters.wait(signer.key, head.caller, wait * 1000, head.signal)

    // Мест ждать нет - отвечаем пустой страницей сразу, IDE спросит снова.
    if (!woken) return ok(page)

    await woken

    return head.signal.aborted ? null : ok(deps.records.pull(signer.key, since))
  }

  const parts = createPartRoutes(deps)
  /** Адрес → его методы: у /v1/part два - отдать часть и положить её. */
  const routes = new Map<string, Map<string, Route>>([
    ['/v1/push', new Map([['POST', { handler: push, writes: true, maxBody: deps.maxBodyBytes }]])],
    ['/v1/pull', new Map([['GET', { handler: pull, writes: false, maxBody: 0 }]])],
    [
      '/v1/part',
      new Map<string, Route>([
        ['GET', { handler: parts.get, writes: false, maxBody: 0, check: parts.checkId }],
        [
          'POST',
          { handler: parts.put, writes: true, maxBody: deps.maxPartBytes, check: parts.checkId },
        ],
      ]),
    ],
    // Удаление освобождает место: на полном диске отказывать ему - держать диск полным.
    [
      '/v1/parts/delete',
      new Map([['POST', { handler: parts.remove, writes: false, maxBody: DELETE_BODY_BYTES }]]),
    ],
  ])

  /** С прочитанным телом: подпись целиком, предел аккаунта, обработчик. */
  const run =
    (route: Route, head: CloudHead) =>
    async (body: Buffer): Promise<Reply> => {
      const check = deps.signatures.check(head, body)

      if (!check.ok) return signatureFailure(check)

      // Предел на аккаунт - после подписи: иначе чужой ключ в заголовке выбирал бы его предел.
      const take = deps.forAccount(check.signer.key)

      if (take !== 'ok')
        return limitRefusal(take, 'Too many requests for this account, try later.').reply

      deps.records.see(check.signer.key)

      try {
        return await route.handler(head, body, check.signer)
      } catch (error) {
        if (error instanceof Refusal) return error.reply

        throw error
      }
    }

  const refuse = (reply: CloudResponse): Admission => ({ kind: 'refuse', reply })

  return (head) => {
    const take = deps.fromCaller(head.caller, head.method)

    if (take !== 'ok') return refuse(limitRefusal(take, 'Too many requests, try later.').reply)

    const methods = routes.get(head.path)

    if (!methods) return refuse(failure('not-found', 'No such address.'))

    const route = methods.get(head.method)

    if (!route) {
      const allowed = [...methods.keys()]

      return refuse({
        ...failure('method-not-allowed', `${head.path} takes ${allowed.join(' or ')} only.`),
        headers: { allow: allowed.join(', ') },
      })
    }

    if (head.method === 'GET' && head.body !== 0)
      return refuse(failure('bad-request', 'A GET request carries no body.'))

    if (head.body !== 'unknown' && head.body > route.maxBody)
      return refuse(failure('too-large', `The body is over ${route.maxBody} bytes.`))

    const signed = deps.signatures.precheck(head)

    if (!signed.ok) return refuse(signatureFailure(signed))

    const refused = route.check?.(head)

    if (refused) return refuse(refused)

    if (route.writes && !deps.hasRoom())
      return refuse(failure('server-full', 'The server is out of disk space, try later.'))

    return {
      kind: 'read',
      // Без заявленной длины место занимается под самое большое тело маршрута.
      reserve: head.body === 'unknown' ? route.maxBody : head.body,
      limit: route.maxBody,
      run: run(route, head),
    }
  }
}
