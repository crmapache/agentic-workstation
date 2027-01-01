import type { AccountsState } from '@shared/accounts'

import type { AccAccount } from './acc-import'
import { importableOf } from './acc-import'
import type { StoredAccounts } from './account-store'
import type { AccountIdentity } from './identity-probe'
import { accountKey } from './identity-probe'

/** Из чего складывается список аккаунтов: реестр и то, что IDE узнала с запуска. */
export type AccountFacts = {
  stored: StoredAccounts
  /** Вошёл ли CLI в хранилище, по id; нет записи - не спрашивали. */
  signedIn: ReadonlyMap<string, boolean>
  /** Обычный вход Claude Code: записи в реестре у него нет. */
  ordinary: { who: AccountIdentity | null; plan: string }
  /** Чужие аккаунты по ключам (ADR 0309): стоят после своих. */
  shared: AccountsState['accounts']
  importable: readonly AccAccount[]
  signingIn: string | null
  lastOutcome: AccountsState['lastOutcome']
}

/** Аккаунты такими, какими их видит окно: обычный вход первым, хранилища и токены - не отсюда. */
export const accountsView = (facts: AccountFacts): Omit<AccountsState, 'usage'> => {
  const { stored, signedIn, ordinary } = facts
  const { who, plan } = ordinary
  const first = { id: '', alias: stored.defaultAlias, email: who?.email ?? '', plan }

  return {
    current: stored.current,
    accounts: [
      ...[{ ...first, external: false }, ...stored.accounts].map((account) => ({
        id: account.id,
        alias: account.alias,
        email: account.email,
        plan: account.plan,
        external: account.external,
        signedIn: signedIn.get(account.id) ?? null,
      })),
      ...facts.shared,
    ],
    importable: importableOf(
      facts.importable,
      stored.accounts,
      who && accountKey(who.email, who.orgUuid),
    ).map(({ sourceId, alias, email, plan: tariff }) => ({ sourceId, alias, email, plan: tariff })),
    signingIn: facts.signingIn,
    lastOutcome: facts.lastOutcome,
  }
}
