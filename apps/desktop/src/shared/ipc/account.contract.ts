import type { BigItem, AccountMerge, AccountState, AccountOutcome } from '../account'

/**
 * Часть контракта (contract.ts) про аккаунт IDE по почте (ADR 0276). Окно показывает шаг входа и
 * отдаёт ответы человека; ключи и жетоны входа живут в главном процессе. Правила -
 * .claude/rules/ipc-contract.md.
 */
export type AccountInvokeContract = {
  'account:state': { request: void; response: AccountState }
  /** Прислать код на почту. */
  'account:sendCode': { request: { email: string }; response: AccountOutcome }
  'account:checkCode': { request: { code: string }; response: AccountOutcome }
  /** Ключ восстановления вместо «да» другого компьютера. */
  'account:useRecoveryKey': { request: { key: string }; response: AccountOutcome }
  /** Что сделать со своими досками и записями; force - перейти, хотя часть файлов не скачалась. */
  'account:merge': { request: { choice: AccountMerge; force: boolean }; response: AccountOutcome }
  /** Уйти со шага входа. */
  'account:cancel': { request: void; response: AccountState }
  /** Свежий список компьютеров и место. */
  'account:refresh': { request: void; response: AccountOutcome }
  /** Убрать компьютер из списка; null - прежние версии IDE. */
  'account:removeComputer': { request: { key: string | null }; response: AccountOutcome }
  /** Самое крупное в аккаунте, что можно удалить ради места. */
  'account:bigItems': { request: void; response: BigItem[] }
  /** Удалить навсегда: страницы - со ссылкой и комментариями, файлы - из облака и со всех компьютеров. */
  'account:freeUp': { request: { ids: string[] }; response: AccountOutcome }
  'account:signOut': { request: void; response: AccountOutcome }
  /** Удалить аккаунт для всех компьютеров - после «да» в системном окне. */
  'account:delete': { request: void; response: AccountOutcome }
}

export type AccountEventContract = {
  'account:changed': AccountState
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const ACCOUNT_CHANNELS = {
  'account:state': true,
  'account:sendCode': true,
  'account:checkCode': true,
  'account:useRecoveryKey': true,
  'account:merge': true,
  'account:cancel': true,
  'account:refresh': true,
  'account:removeComputer': true,
  'account:bigItems': true,
  'account:freeUp': true,
  'account:signOut': true,
  'account:delete': true,
} satisfies Record<keyof AccountInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const ACCOUNT_EVENTS = {
  'account:changed': true,
} satisfies Record<keyof AccountEventContract, true>
