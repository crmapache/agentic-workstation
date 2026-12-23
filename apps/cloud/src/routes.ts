import { createAccountRoutes } from './account-routes.ts'
import type { Accounts } from './accounts.ts'
import type { SignatureDesk, SignatureRefusal } from './auth.ts'
import type { Mailer } from './mail.ts'
import { ACT_BODY_BYTES, createPageRoutes, PUBLISH_BODY_BYTES } from './page-routes.ts'
import type { Pages } from './pages.ts'
import { createPairRoutes } from './pair-routes.ts'
import type { Pairings } from './pairings.ts'
import { createPartRoutes, DELETE_BODY_BYTES } from './part-routes.ts'
import type { Parts } from './parts.ts'
import type { Take } from './rate-limit.ts'
import { createRecordRoutes } from './record-routes.ts'
import type { Records } from './records.ts'
import type { CloudResponse } from './replies.ts'
import { busy, failure, Refusal, limitRefusal } from './replies.ts'
import type { Reply, Handler, CloudHead } from './request.ts'
import type { SignIn } from './sign-in.ts'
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
  /**
   * Кто может звать: 'member' - компьютер аккаунта (так по умолчанию), 'anyone' - любой подписавший:
   * вход и передача ключа, где аккаунта у компьютера ещё нет, и привязка почты, которую доказывает
   * вход, а не список компьютеров.
   */
  open?: 'anyone'
}

/** Тела маршрутов аккаунта - короткий JSON: имена, коды, ключи. */
const SMALL_BODY_BYTES = 4 * 1024

export type RouteDeps = {
  records: Records
  parts: Parts
  accounts: Accounts
  signIn: SignIn
  pairings: Pairings
  pages: Pages
  mailer: Mailer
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
  const records = createRecordRoutes(deps)
  const account = createAccountRoutes(deps)
  const pair = createPairRoutes(deps)
  const parts = createPartRoutes(deps)
  const pages = createPageRoutes(deps)
  const get = (handler: Handler, more: Partial<Route> = {}): Map<string, Route> =>
    new Map([['GET', { handler, writes: false, maxBody: 0, ...more }]])
  const post = (handler: Handler, more: Partial<Route> = {}): Map<string, Route> =>
    new Map([['POST', { handler, writes: false, maxBody: SMALL_BODY_BYTES, ...more }]])
  /** Адрес → его методы: у /v1/part два - отдать часть и положить её. */
  const routes = new Map<string, Map<string, Route>>([
    ['/v1/push', post(records.push, { writes: true, maxBody: deps.maxBodyBytes })],
    ['/v1/pull', get(records.pull)],
    [
      '/v1/part',
      new Map([
        ...get(parts.get, { check: parts.checkId }),
        ...post(parts.put, { writes: true, maxBody: deps.maxPartBytes, check: parts.checkId }),
      ]),
    ],
    // Удаление освобождает место: на полном диске отказывать ему - держать диск полным.
    ['/v1/parts/delete', post(parts.remove, { maxBody: DELETE_BODY_BYTES })],
    ['/v1/reserve', post(parts.reserve, { writes: true })],
    // Аккаунт по почте (ADR 0276).
    ['/v1/sign-in/code', post(account.sendCode, { open: 'anyone' })],
    ['/v1/sign-in/check', post(account.checkCode, { open: 'anyone' })],
    ['/v1/account', get(account.info)],
    ['/v1/account/claim', post(account.claim, { writes: true, open: 'anyone' })],
    ['/v1/account/delete', post(account.deleteAccount)],
    ['/v1/devices/hello', post(account.hello, { writes: true })],
    ['/v1/devices/remove', post(account.removeDevice)],
    [
      '/v1/pair',
      new Map([...get(pair.status, { open: 'anyone' }), ...post(pair.start, { open: 'anyone' })]),
    ],
    // Публичные страницы (ADR 0279): гость ходит не сюда, а на их домен (page-site.ts).
    ['/v1/page', post(pages.publish, { writes: true, maxBody: PUBLISH_BODY_BYTES })],
    ['/v1/page/delete', post(pages.remove)],
    ['/v1/page/act', post(pages.act, { writes: true, maxBody: ACT_BODY_BYTES })],
    ['/v1/pages/threads', get(pages.threads)],
    ['/v1/pair/reveal', post(pair.reveal, { open: 'anyone' })],
    ['/v1/pair/offer', post(pair.offer)],
    ['/v1/pair/answer', post(pair.answer)],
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

      try {
        if (route.open !== 'anyone') deps.accounts.admit(check.signer)

        deps.records.see(check.signer.key)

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
