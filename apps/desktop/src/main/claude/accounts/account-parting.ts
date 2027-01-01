import type { StoredAccount, StoredAccounts } from './account-store'
import type { AccountIdentity } from './identity-probe'

/** Новая строка прежнего аккаунта: её id, хранилище и тариф, если он там уже вошёл. */
export type FreshRow = { id: string; drawer: string; plan?: string }

/** Чей вход лёг поверх прежнего: кто, тариф, отметка входа и когда это заметили. */
export type Stranger = { who: AccountIdentity; plan: string; stamp: string; now: number }

/**
 * В хранилище записи лёг вход другого аккаунта (ADR 0318): хранилище и id остаются за тем, кто в
 * нём теперь, безымянной строкой, а прежний аккаунт - имя, почта, место в работе - уходит в новую
 * строку: с пустым хранилищем он ждёт входа. Новый id у прежнего нарочно: работа идёт за id аккаунта,
 * и для чатов, заданий и сценариев это обычная смена аккаунта - процессы на чужом входе встают.
 */
export const partStranger = (
  stored: StoredAccounts,
  id: string,
  fresh: FreshRow,
  { who, plan, stamp, now }: Stranger,
): StoredAccounts => {
  const follow = (account: string) => (account === id ? fresh.id : account)

  return {
    ...stored,
    current: follow(stored.current),
    own: follow(stored.own),
    accounts: stored.accounts.flatMap((account): StoredAccount[] =>
      account.id === id
        ? [
            {
              ...account,
              id: fresh.id,
              drawer: fresh.drawer,
              plan: fresh.plan ?? account.plan,
              seal: '',
              external: false,
            },
            {
              ...account,
              alias: '',
              email: who.email,
              orgUuid: who.orgUuid,
              plan,
              seal: stamp,
              addedAt: now,
            },
          ]
        : [account],
    ),
  }
}
