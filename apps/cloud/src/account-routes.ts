import type {
  AccountInfo,
  SignInCodeResponse,
  SignInCheckResponse,
} from '@agentic-workstation/cloud-protocol/account-api'
import {
  claimSchema,
  CODE_LIFE_MS,
  CODE_AGAIN_MS,
  signInCodeSchema,
  deviceHelloSchema,
  signInCheckSchema,
  deviceRemoveSchema,
} from '@agentic-workstation/cloud-protocol/account-api'

import type { Accounts } from './accounts.ts'
import type { Mailer } from './mail.ts'
import type { Parts } from './parts.ts'
import type { Take } from './rate-limit.ts'
import { ok, Refusal, limitRefusal } from './replies.ts'
import type { Handler } from './request.ts'
import { bodyOf } from './request.ts'
import type { SignIn } from './sign-in.ts'
import type { Waiters } from './waiters.ts'

export type AccountRouteDeps = {
  accounts: Accounts
  signIn: SignIn
  mailer: Mailer
  parts: Parts
  waiters: Waiters
  /** Можно ли с этого адреса завести ещё один аккаунт. */
  newAccount: (caller: string) => Take
  log: (line: string) => void
}

/**
 * Маршруты аккаунта (ADR 0276). Вход (код и его проверка) подписан ключом устройства: аккаунта у
 * нового компьютера ещё нет. Всё остальное - ключом аккаунта и ключом устройства вместе.
 */
export const createAccountRoutes = (deps: AccountRouteDeps) => {
  const sendCode: Handler = async (head, body, signer) => {
    const { email, device } = bodyOf(signInCodeSchema, body)
    const code = deps.signIn.issue(email, signer.key, head.caller)

    try {
      await deps.mailer.code(email, code, device.name)
    } catch (error) {
      deps.signIn.cancel(email, signer.key)
      // Адрес в журнал не пишем: журнал живёт дольше входа и видит его не только сервер.
      deps.log(`письмо с кодом не ушло: ${error instanceof Error ? error.message : String(error)}`)

      throw new Refusal('server', 'The letter could not be sent, try later.', 503)
    }

    return ok<SignInCodeResponse>({ ok: true, expiresIn: CODE_LIFE_MS, againIn: CODE_AGAIN_MS })
  }

  const checkCode: Handler = (_head, body, signer) => {
    const { email, code } = bodyOf(signInCheckSchema, body)
    const result = deps.signIn.check(email, signer.key, code)

    return ok<SignInCheckResponse>(
      result.ok ? { ...result, account: deps.accounts.accountOf(email) } : result,
    )
  }

  const claim: Handler = (head, body, signer) => {
    const { session, device } = bodyOf(claimSchema, body)
    const email = deps.signIn.emailOf(session, signer.device)

    if (email === null) throw new Refusal('signed-out', 'Sign in again: ask for a new code.')

    deps.accounts.claim(signer, email, device, () => {
      const take = deps.newAccount(head.caller)

      if (take !== 'ok')
        throw limitRefusal(take, 'Too many new accounts from this address, try later.')
    })
    deps.signIn.finish(session)
    deps.waiters.wake(signer.key)

    return ok<AccountInfo>(deps.accounts.info(signer))
  }

  const info: Handler = (_head, _body, signer) => ok<AccountInfo>(deps.accounts.info(signer))

  const hello: Handler = (_head, body, signer) => {
    deps.accounts.hello(signer, bodyOf(deviceHelloSchema, body).device)

    return ok<AccountInfo>(deps.accounts.info(signer))
  }

  /** Убранный компьютер узнаёт об этом сразу: его долгий забор просыпается и получает отказ. */
  const removeDevice: Handler = (_head, body, signer) => {
    deps.accounts.remove(signer, bodyOf(deviceRemoveSchema, body).key)
    deps.waiters.wake(signer.key)

    return ok<AccountInfo>(deps.accounts.info(signer))
  }

  const deleteAccount: Handler = (_head, _body, signer) => {
    deps.parts.forget(signer.key)
    deps.accounts.delete(signer.key)
    deps.waiters.wake(signer.key)
    deps.log(`аккаунт ${signer.id} удалён`)

    return ok({ ok: true })
  }

  return { sendCode, checkCode, claim, info, hello, removeDevice, deleteAccount }
}
