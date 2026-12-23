import type { PairStatus, PairStartResponse } from '@agentic-workstation/cloud-protocol/account-api'
import {
  PAIRING_LIFE_MS,
  pairOfferSchema,
  pairStartSchema,
  pairAnswerSchema,
  pairRevealSchema,
} from '@agentic-workstation/cloud-protocol/account-api'
import { MAX_WAIT_SECONDS } from '@agentic-workstation/cloud-protocol/api'

import type { Accounts } from './accounts.ts'
import type { Pairings } from './pairings.ts'
import { intParam } from './query.ts'
import { ok, failure, Refusal } from './replies.ts'
import type { Handler } from './request.ts'
import { bodyOf } from './request.ts'
import type { SignIn } from './sign-in.ts'
import type { Waiters } from './waiters.ts'

export type PairRouteDeps = {
  accounts: Accounts
  signIn: SignIn
  pairings: Pairings
  waiters: Waiters
}

/** Чем будят новый компьютер: своё ожидание на просьбу, а не на аккаунт. */
const waitKey = (id: string) => `pair:${id}`

/**
 * Передача ключа новому компьютеру (ADR 0276). Новый подписывает запросы ключом устройства - ключа
 * аккаунта у него ещё нет, поэтому почту доказывает вход (session). Компьютер аккаунта узнаёт о
 * просьбе из своего долгого забора и отвечает подписью аккаунта.
 */
export const createPairRoutes = (deps: PairRouteDeps) => {
  const start: Handler = (_head, body, signer) => {
    const { session, commitment, device } = bodyOf(pairStartSchema, body)
    const email = deps.signIn.emailOf(session, signer.key)
    const account = email === null ? null : deps.accounts.accountOf(email)

    if (account === null) throw new Refusal('signed-out', 'Sign in again: ask for a new code.')

    const id = deps.pairings.start(account, signer.key, device, commitment)

    deps.waiters.wake(account)

    return ok<PairStartResponse>({ id, expiresIn: PAIRING_LIFE_MS })
  }

  const status: Handler = async (head, _body, signer) => {
    const id = head.query.get('id') ?? ''
    const wait = intParam(head.query, 'wait', MAX_WAIT_SECONDS, 0)

    if (wait === null) return failure('bad-request', 'wait is a whole number of seconds.')

    const seen = head.query.get('seen')
    const now = deps.pairings.status(id, signer.key)

    if (wait === 0 || now.state !== (seen ?? 'waiting')) return ok<PairStatus>(now)

    await deps.waiters.wait(waitKey(id), head.caller, wait * 1000, head.signal)

    return head.signal.aborted ? null : ok<PairStatus>(deps.pairings.status(id, signer.key))
  }

  const reveal: Handler = (_head, body, signer) => {
    const { id, key, nonce } = bodyOf(pairRevealSchema, body)

    deps.waiters.wake(deps.pairings.reveal(id, signer.key, { key, nonce }))

    return ok({ ok: true })
  }

  const offer: Handler = (_head, body, signer) => {
    const { id, key, nonce } = bodyOf(pairOfferSchema, body)
    const here = deps.accounts.info(signer).devices.find((device) => device.isHere)

    if (!here) throw new Refusal('device-unknown', 'Only a computer of the account can answer.')

    deps.pairings.offer(id, signer.key, here.key, here.name, { key, nonce })
    deps.waiters.wake(waitKey(id))
    deps.waiters.wake(signer.key)

    return ok({ ok: true })
  }

  const answer: Handler = (_head, body, signer) => {
    const { id, sealed } = bodyOf(pairAnswerSchema, body)

    if (!deps.accounts.isMember(signer.key, signer.device) || signer.device === null)
      throw new Refusal('device-unknown', 'Only a computer of the account can answer.')

    const pairing = deps.pairings.answer(id, signer.key, signer.device, sealed)

    // «Да» человека впускает и в строгий аккаунт: список знает компьютер до его первого запроса.
    if (sealed !== null) deps.accounts.welcome(signer.key, pairing.key, pairing.device)

    deps.waiters.wake(waitKey(id))
    deps.waiters.wake(signer.key)

    return ok({ ok: true })
  }

  return { start, status, reveal, offer, answer }
}
