import type {
  VaultWire,
  VaultEntryWire,
} from '@agentic-workstation/remote-protocol/vault-wire-types'

/** Хост первого сайта записи - подпись строки, когда логина нет. */
export const hostOf = (url: string): string => {
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).host
  } catch {
    return url
  }
}

/** Ищется по имени, сайтам и логину - тому, что человек помнит о записи, без регистра. */
export const matchesQuery = (entry: VaultEntryWire, query: string): boolean => {
  const wanted = query.trim().toLowerCase()

  if (!wanted) return true

  return [entry.title, entry.username, ...entry.urls].some((text) =>
    text.toLowerCase().includes(wanted),
  )
}

/** Записи списка: ждущие человека и прочие - найденные по запросу, в порядке IDE. */
export const vaultSections = (vault: VaultWire, query: string) => {
  const found = vault.entries.filter((entry) => matchesQuery(entry, query))

  return {
    waiting: found.filter((entry) => entry.waiting),
    rest: found.filter((entry) => !entry.waiting),
  }
}

/** Есть ли у записи часть входа: вид «вход» или уже вписанные логин, пароль, код. */
export const hasSignIn = (entry: VaultEntryWire): boolean =>
  entry.kind === 'login' || entry.username !== '' || entry.hasPassword || entry.hasTotp

/** Есть ли заметка: у записи-заметки - всегда, у прочих - если уже вписана. */
export const hasNotePart = (entry: VaultEntryWire): boolean =>
  entry.kind === 'note' || entry.hasNote
