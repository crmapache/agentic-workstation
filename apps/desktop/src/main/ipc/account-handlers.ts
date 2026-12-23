import type { BigItem, AccountMerge, AccountOutcome } from '@shared/account'
import type { AccountInvokeContract } from '@shared/ipc/account.contract'

import type { AccountService } from '../cloud/account-service'
import type { InvokeHandlers } from './handle'
import { assertPaths, assertString } from './validate'

type AccountChannels = keyof AccountInvokeContract

const MERGES: readonly AccountMerge[] = ['all', 'boards', 'none']

/** Каналы аккаунта IDE (ADR 0276): проверить запрос и позвать службу. */
export const createAccountHandlers = (
  account: AccountService,
  space: {
    bigItems: () => BigItem[]
    freeUp: (ids: readonly string[]) => Promise<AccountOutcome>
  },
): Pick<InvokeHandlers, AccountChannels> => ({
  'account:state': () => account.state(),
  'account:sendCode': ({ email }) => {
    assertString(email, 'email')

    return account.sendCode(email)
  },
  'account:checkCode': ({ code }) => {
    assertString(code, 'code')

    return account.checkCode(code)
  },
  'account:useRecoveryKey': ({ key }) => {
    assertString(key, 'key')

    return account.useRecoveryKey(key)
  },
  'account:merge': ({ choice, force }) => {
    if (!MERGES.includes(choice)) throw new TypeError('choice')

    return account.merge(choice, force === true)
  },
  'account:cancel': () => account.cancel(),
  'account:refresh': () => account.refresh(),
  'account:removeComputer': ({ key }) => {
    if (key !== null) assertString(key, 'key')

    return account.removeComputer(key)
  },
  'account:bigItems': () => space.bigItems(),
  'account:freeUp': ({ ids }) => space.freeUp(assertPaths(ids, 'ids')),
  'account:signOut': () => account.signOut(),
  'account:delete': () => account.deleteAccount(),
})
