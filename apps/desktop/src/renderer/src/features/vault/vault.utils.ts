import { hostOfUrl } from '@shared/secret-sites'
import type { SecretEntryView } from '@shared/secrets'

/** Хост первого сайта записи, у которого он есть: «github.com»; нет ни одного - null. */
export const firstHost = (entry: Pick<SecretEntryView, 'urls'>): string | null => {
  for (const url of entry.urls) {
    const host = hostOfUrl(url)

    if (host) return host
  }

  return null
}

/**
 * Подходит ли запись под поиск: по имени, сайтам, логину и именам переменных, без учёта
 * регистра. Значений секретов окно не знает - и не ищет по ним.
 */
export const matchesQuery = (entry: SecretEntryView, query: string): boolean => {
  const needle = query.trim().toLowerCase()

  if (!needle) return true

  return [entry.title, entry.username, ...entry.urls, ...entry.vars.map((one) => one.name)].some(
    (text) => text.toLowerCase().includes(needle),
  )
}

/** Записи под поиск по алфавиту имён: так их ищут глазами, как в менеджере паролей. */
export const filterEntries = (
  entries: readonly SecretEntryView[],
  query: string,
): SecretEntryView[] =>
  entries
    .filter((entry) => matchesQuery(entry, query))
    .toSorted((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))

/** Записи разделами: свои записи проекта и общие на все проекты (они живут в Home). */
export const splitByScope = (
  entries: readonly SecretEntryView[],
): { project: SecretEntryView[]; everywhere: SecretEntryView[] } => ({
  project: entries.filter((entry) => entry.scope === 'project'),
  everywhere: entries.filter((entry) => entry.scope === 'everywhere'),
})

/**
 * Адрес ссылки на сайт записи: «github.com» - «https://github.com»; не адрес сайта (нет хоста,
 * не http) - null, такой показывается текстом, а не ссылкой.
 */
export const siteHref = (url: string): string | null => {
  const trimmed = url.trim()

  if (!hostOfUrl(trimmed)) return null

  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

/** Сколько целых секунд осталось до момента (срок кода 2FA, очистка буфера); прошёл - 0. */
export const secondsLeft = (until: number, now: number): number =>
  Math.max(0, Math.ceil((until - now) / 1000))
