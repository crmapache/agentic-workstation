/**
 * Чужой аккаунт (ADR 0309) стоит в списке аккаунтов провайдера рядом со своими, поэтому у него
 * такой же id. Приставка не даёт ему совпасть ни с хранилищем входа Claude, ни с папкой Codex.
 */
const PREFIX = 'shared:'

export const sharedAccountId = (keyId: string): string => `${PREFIX}${keyId}`

/** Ключ, по которому работает аккаунт; свой аккаунт - null. */
export const sharedKeyIdOf = (accountId: string): string | null =>
  accountId.startsWith(PREFIX) ? accountId.slice(PREFIX.length) : null

/** Уходит ли работа с одного аккаунта на другой за пределы этого компьютера или обратно. */
export const crossesShare = (from: string, to: string): boolean =>
  from !== to && (sharedKeyIdOf(from) !== null || sharedKeyIdOf(to) !== null)
