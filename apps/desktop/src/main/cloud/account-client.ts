import type {
  PairHalf,
  DeviceInfo,
  PairStatus,
  AccountInfo,
  PairStartResponse,
  SignInCodeResponse,
  SignInCheckResponse,
} from '@agentic-workstation/cloud-protocol/account-api'
import type { SigningPair } from '@agentic-workstation/cloud-protocol/node-signer'

import { jsonOf, signedFetch } from './cloud-client'

const TIMEOUT_MS = 20_000
/** Письмо уходит через почтовую службу: ей нужно дольше. */
const LETTER_TIMEOUT_MS = 30_000

type Send = ReturnType<typeof signedFetch>

const post = async <T>(send: Send, path: string, body: object, timeoutMs = TIMEOUT_MS) =>
  jsonOf<T>(await send({ method: 'POST', path, body: JSON.stringify(body), timeoutMs }))

/**
 * Вход и передача ключа (ADR 0276): подписаны ключом устройства - ключа аккаунта у нового
 * компьютера ещё нет.
 */
export const guestClient = (baseUrl: string, device: SigningPair, life?: AbortSignal) => {
  const send = signedFetch(baseUrl, { account: device, ...(life && { life }) })

  return {
    sendCode: (email: string, info: DeviceInfo) =>
      post<SignInCodeResponse>(
        send,
        '/v1/sign-in/code',
        { email, device: info },
        LETTER_TIMEOUT_MS,
      ),
    checkCode: (email: string, code: string) =>
      post<SignInCheckResponse>(send, '/v1/sign-in/check', { email, code }),
    startPair: (session: string, commitment: string, info: DeviceInfo) =>
      post<PairStartResponse>(send, '/v1/pair', { session, commitment, device: info }),
    revealPair: (id: string, half: PairHalf) =>
      post<{ ok: true }>(send, '/v1/pair/reveal', { id, ...half }),
    /** Ход передачи; seen - что уже знаем: ответ придёт с новостью или через wait секунд. */
    pairStatus: async (id: string, seen: PairStatus['state'], wait: number) =>
      jsonOf<PairStatus>(
        await send({
          method: 'GET',
          path: `/v1/pair?id=${encodeURIComponent(id)}&seen=${seen}&wait=${wait}`,
          body: '',
          timeoutMs: wait * 1000 + TIMEOUT_MS,
        }),
      ),
  }
}

export type GuestClient = ReturnType<typeof guestClient>

/** Аккаунт глазами его компьютера: подписи ключа аккаунта и ключа устройства вместе. */
export const memberClient = (baseUrl: string, account: SigningPair, device: SigningPair) => {
  const send = signedFetch(baseUrl, { account, device })

  return {
    claim: (session: string, info: DeviceInfo) =>
      post<AccountInfo>(send, '/v1/account/claim', { session, device: info }),
    hello: (info: DeviceInfo) => post<AccountInfo>(send, '/v1/devices/hello', { device: info }),
    info: async () =>
      jsonOf<AccountInfo>(
        await send({ method: 'GET', path: '/v1/account', body: '', timeoutMs: TIMEOUT_MS }),
      ),
    /** Убрать компьютер; null - прежние версии IDE. */
    removeDevice: (key: string | null) => post<AccountInfo>(send, '/v1/devices/remove', { key }),
    deleteAccount: () => post<{ ok: true }>(send, '/v1/account/delete', {}),
    offerPair: (id: string, half: PairHalf) =>
      post<{ ok: true }>(send, '/v1/pair/offer', { id, ...half }),
    answerPair: (id: string, sealed: string | null) =>
      post<{ ok: true }>(send, '/v1/pair/answer', { id, sealed }),
  }
}

export type MemberClient = ReturnType<typeof memberClient>
