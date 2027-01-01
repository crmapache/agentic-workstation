import { isRecord } from '@shared/records'

import type { CodexAuth, CodexCatalog } from '../catalog/codex-catalog'
import { HarnessRefusal } from '../../project-harness/harness-refusal'

/** Вход для процесса без своего `auth.json`: `account/login/start` app-server. */
export type CodexSignIn =
  | { type: 'apiKey'; apiKey: string }
  | {
      type: 'chatgptAuthTokens'
      accessToken: string
      chatgptAccountId: string
      chatgptPlanType: string | null
    }

const CLAIMS = 'https://api.openai.com/auth'

/** Чей это токен - из него самого: id рабочего места и тариф нужны каждому запросу. */
const claimsOf = (token: string): Record<string, unknown> => {
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    )
    const claims = isRecord(payload) ? payload[CLAIMS] : null

    return isRecord(claims) ? claims : {}
  } catch {
    return {}
  }
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

export const signInOf = (auth: CodexAuth | null): CodexSignIn => {
  const token = auth?.token ?? ''

  if (!auth?.method || !token) throw new HarnessRefusal('codex-sign-in')
  if (auth.method === 'apikey') return { type: 'apiKey', apiKey: token }

  const claims = claimsOf(token)
  const account = text(claims['chatgpt_account_id'])

  if (auth.method !== 'chatgpt' || !account) throw new HarnessRefusal('codex-sign-in', auth.method)

  return {
    type: 'chatgptAuthTokens',
    accessToken: token,
    chatgptAccountId: account,
    chatgptPlanType: text(claims['chatgpt_plan_type']) || null,
  }
}

/**
 * Вход аккаунта - из его настоящей папки, силами самого Codex (процесс-каталог): обновляет токен и
 * пишет `auth.json` только он, с его же замком. Процессу без личного слоя достаётся готовый токен, и
 * за свежим он приходит сюда же - второй копии входа, которая разошлась бы с первой, нет нигде.
 */
export class CodexTokens {
  constructor(private readonly catalogOf: (accountId: string) => Pick<CodexCatalog, 'auth'>) {}

  async signIn(accountId: string, isRefresh = false): Promise<CodexSignIn> {
    return signInOf(await this.catalogOf(accountId).auth(isRefresh))
  }
}
