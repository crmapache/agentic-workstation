import { hostOfUrl } from '@shared/secret-sites'
import type { SecretScope, SecretEntryView, SecretFolderView } from '@shared/secrets'

import type { SectionGroups } from './vault.types'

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

/**
 * Записи раздела по папкам под поиск. Без поиска видны все папки, пустые тоже. С поиском - папки
 * с найденными записями, а папка, чьё имя подходит, - со всеми своими записями. Запись, чьей
 * папки в разделе нет (удалили на другом компьютере), - без папки.
 */
export const groupByFolder = (
  entries: readonly SecretEntryView[],
  folders: readonly SecretFolderView[],
  scope: SecretScope,
  query: string,
): SectionGroups => {
  const needle = query.trim().toLowerCase()
  const own = folders.filter((folder) => folder.scope === scope)
  const inScope = entries.filter((entry) => entry.scope === scope)
  const sorted = (list: readonly SecretEntryView[]) => filterEntries(list, '')
  const isKnown = (entry: SecretEntryView) => own.some((folder) => folder.id === entry.folder)

  return {
    folders: own.flatMap((folder) => {
      const inside = inScope.filter((entry) => entry.folder === folder.id)
      const nameMatches = needle !== '' && folder.name.toLowerCase().includes(needle)
      const shown = nameMatches ? inside : inside.filter((entry) => matchesQuery(entry, query))

      return !needle || shown.length > 0 ? [{ folder, entries: sorted(shown) }] : []
    }),
    loose: sorted(inScope.filter((entry) => !isKnown(entry) && matchesQuery(entry, query))),
  }
}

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
