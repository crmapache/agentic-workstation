import type { AccountState, AccountOutcome, AccountErrorCode } from '@shared/account'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { invoke } from '../lib/ipc'
import { useIpcEvent } from '../lib/ipc.hooks'
import { QUERY_KEYS } from './query-keys'

/**
 * Аккаунт IDE по почте (ADR 0276): шаг входа, компьютеры и место. Ход входа ведёт главный процесс,
 * здесь - его зеркало.
 */
export const useAccountState = () =>
  useQuery({
    queryKey: QUERY_KEYS.accountState,
    queryFn: () => invoke('account:state'),
    staleTime: Infinity,
  })

/** Подписка аккаунта, одна на окно: состояние - в кэш. */
export const useAccountSync = () => {
  const queryClient = useQueryClient()

  useIpcEvent('account:changed', (state) => {
    queryClient.setQueryData<AccountState>(QUERY_KEYS.accountState, state)
  })
}

/** Почему не вышло и сколько файлов не скачалось (filesMissing); null - вышло. */
export type AccountRefusal = { code: AccountErrorCode; count: number } | null

/**
 * Действия аккаунта. Каждое отвечает новым состоянием - оно сразу в кэш - и отказом, если он есть:
 * слова отказа пишет тот, кто звал.
 */
export const useAccountActions = () => {
  const queryClient = useQueryClient()
  const put = (state: AccountState) => queryClient.setQueryData(QUERY_KEYS.accountState, state)
  const settle = (outcome: AccountOutcome): AccountRefusal => {
    put(outcome.state)

    return outcome.ok ? null : { code: outcome.code, count: outcome.count ?? 0 }
  }

  return {
    sendCode: async (email: string) => settle(await invoke('account:sendCode', { email })),
    checkCode: async (code: string) => settle(await invoke('account:checkCode', { code })),
    useRecoveryKey: async (key: string) => settle(await invoke('account:useRecoveryKey', { key })),
    merge: async (choice: 'all' | 'boards' | 'none', force = false) =>
      settle(await invoke('account:merge', { choice, force })),
    cancel: async () => put(await invoke('account:cancel')),
    refresh: async () => settle(await invoke('account:refresh')),
    removeComputer: async (key: string | null) =>
      settle(await invoke('account:removeComputer', { key })),
    /** Удалить крупное навсегда: ответ - уже со свободным местом. */
    freeUp: async (ids: string[]) => settle(await invoke('account:freeUp', { ids })),
    signOut: async () => settle(await invoke('account:signOut')),
    /** Последнее слово - в системном окне главного процесса. */
    deleteAccount: async () => settle(await invoke('account:delete')),
  }
}
