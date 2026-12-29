import type { AccountsState } from '@shared/accounts'
import type { AgentPanelState } from '@shared/conversation'

/**
 * Экран входа вместо панели: CLI нашёлся, а аккаунт в работе точно не вошёл. Поле ввода
 * без входа было бы нечестным: агент на каждое сообщение отвечал бы одной строкой про
 * /login, а /login в потоке недоступен.
 */
export const needsSignIn = (state: AgentPanelState | undefined): boolean => {
  if (state?.cli !== 'found') return false

  const { current, accounts } = state.accounts

  return accounts.find((account) => account.id === current)?.signedIn === false
}

/**
 * Другие аккаунты, которые вошли: на экране входа - выход переключением, а не тупик. С закрытого
 * чужого аккаунта (ADR 0309) - и те, о которых ещё не спрашивали: войти на нём самом нельзя.
 */
export const otherSignedIn = (accounts: AccountsState) => {
  const isShared = accounts.accounts.some((one) => one.id === accounts.current && one.shared)

  return accounts.accounts.filter(
    (one) => one.id !== accounts.current && (isShared ? one.signedIn !== false : one.signedIn),
  )
}
