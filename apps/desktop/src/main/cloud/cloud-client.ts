import type { CloudFailure } from '@shared/cloud'

import type {
  PushRecord,
  PullResponse,
  PushResponse,
  CloudErrorCode,
} from '@agentic-workstation/cloud-protocol/api'
import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import { signedHeaders } from '@agentic-workstation/cloud-protocol/node-signer'

/** Разговор с облаком: записать пачку и забрать новое. Подделка в тестах - без сети. */
export type CloudTransport = {
  push: (records: PushRecord[], signal?: AbortSignal) => Promise<PushResponse>
  pull: (since: number, wait: number, signal?: AbortSignal) => Promise<PullResponse>
}

/** Сбой облака: offline - сети нет или сервер не ответил, остальное - код для окна. */
export class CloudFault extends Error {
  constructor(readonly failure: CloudFailure | 'offline') {
    super(failure)
  }
}

const PUSH_TIMEOUT_MS = 30_000
/** Забор с ожиданием держится сервером до wait секунд - запас сверху на сеть. */
const PULL_EXTRA_MS = 15_000

const failureOf = (code: CloudErrorCode | undefined, status: number): CloudFailure | 'offline' => {
  if (code === 'unsigned' || code === 'bad-signature' || status === 401) return 'rejected'
  if (code === 'server-full') return 'offline'
  if (code === 'account-full' || status === 507) return 'accountFull'
  if (status >= 500 || status === 429) return 'offline'

  return 'server'
}

/** Запрос к облаку: метод, путь с запросом, тело (текст JSON или байты части) и сроки. */
export type SignedRequest = {
  method: 'GET' | 'POST'
  path: string
  body: string | Buffer
  contentType?: string
  timeoutMs: number
  signal?: AbortSignal | undefined
}

/**
 * Подписанный запрос к облаку по HTTPS: каждый запрос подписан ключом аккаунта вместе с хостом
 * облака (ADR 0102). Ответ с ошибкой - CloudFault с кодом для окна; 404 отдаётся как есть: части
 * файла (ADR 0236) отвечают им «такой нет», и это не сбой.
 */
export const signedFetch = (baseUrl: string, account: CloudAccount) => {
  const base = new URL(baseUrl)
  const local = base.hostname === 'localhost' || base.hostname === '127.0.0.1'

  // Подпись привязана к хосту, а запись идёт шифром - но адрес без https выдал бы заголовки и
  // время правок кому угодно по дороге. Открытый http - только к своей машине (проверки).
  if (base.protocol !== 'https:' && !(local && base.protocol === 'http:'))
    throw new Error(`Облако только по https: ${base.origin}`)

  return async (request: SignedRequest): Promise<Response> => {
    const { method, path, body, timeoutMs, signal } = request
    const timeout = AbortSignal.timeout(timeoutMs)
    const hasBody = body.length > 0
    let response: Response

    try {
      // Переадресация унесла бы подписанные заголовки на другой хост - её нет.
      response = await fetch(new URL(path, base), {
        method,
        redirect: 'error',
        headers: {
          ...signedHeaders(account, { method, host: base.host, path, body }),
          ...(hasBody ? { 'content-type': request.contentType ?? 'application/json' } : {}),
        },
        ...(hasBody ? { body: typeof body === 'string' ? body : new Uint8Array(body) } : {}),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
    } catch (error) {
      if (signal?.aborted) throw error

      throw new CloudFault('offline')
    }

    if (response.ok || response.status === 404) return response

    const text = await response.text().catch(() => '')
    let code: CloudErrorCode | undefined

    try {
      code = (JSON.parse(text) as { error?: CloudErrorCode }).error
    } catch {
      code = undefined
    }

    console.warn('[cloud] отказ сервера', response.status, code ?? '')
    throw new CloudFault(failureOf(code, response.status))
  }
}

/** Ответ JSON; 404 у записей - отказ сервера, а не «нет». */
const jsonOf = async <T>(response: Response): Promise<T> => {
  if (response.status === 404) throw new CloudFault('server')

  const text = await response.text().catch(() => '')

  try {
    return JSON.parse(text) as T
  } catch {
    throw new CloudFault('badReply')
  }
}

/**
 * Облако по HTTPS. Ответы не проверяются схемой целиком - движок синхронизации сам пропускает
 * запись, которая не открылась шифром.
 */
export const httpTransport = (baseUrl: string, account: CloudAccount): CloudTransport => {
  const send = signedFetch(baseUrl, account)

  return {
    push: async (records, signal) =>
      jsonOf<PushResponse>(
        await send({
          method: 'POST',
          path: '/v1/push',
          body: JSON.stringify({ records }),
          timeoutMs: PUSH_TIMEOUT_MS,
          signal,
        }),
      ),
    pull: async (since, wait, signal) =>
      jsonOf<PullResponse>(
        await send({
          method: 'GET',
          path: `/v1/pull?since=${since}&wait=${wait}`,
          body: '',
          timeoutMs: wait * 1000 + PULL_EXTRA_MS,
          signal,
        }),
      ),
  }
}
