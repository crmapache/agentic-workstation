import { autoIcon, isGeneralIcon } from '@shared/secret-icons'
import type { IconSource } from '@shared/secret-icons'
import { hostOfUrl } from '@shared/secret-sites'
import type { SecretKind, SecretScope, SecretEntryView, SecretFolderView } from '@shared/secrets'

import { serviceLook } from '@agentic-workstation/ui/ServiceIcon.utils'

import { GENERAL_LOOKS } from './vault-icons.constants'
import { KIND_LOOKS } from './vault.constants'
import type { IconLook, SectionGroups } from './vault.types'

/** Рисунок значка по имени: логотип сервиса или общий; незнакомое имя - null. */
export const iconLook = (id: string): IconLook | null =>
  isGeneralIcon(id) ? GENERAL_LOOKS[id] : serviceLook(id)

/** Что нужно знать о записи, чтобы нарисовать её значок: у записи и у формы оно одно. */
export type IconOwner = IconSource & { kind: SecretKind; icon: string | null }

/** Значок, который запись получит сама: по имени и сайту, иначе - по виду (ADR 0254). */
export const autoLook = (owner: Omit<IconOwner, 'icon'>): IconLook => {
  const id = autoIcon(owner)

  return (id ? iconLook(id) : null) ?? KIND_LOOKS[owner.kind]
}

/**
 * Значок записи - один у плитки, в форме и в шапке окна: выбранный, а без выбора (или когда
 * выбран значок из версии новее) - подобранный.
 */
export const ownerLook = (owner: IconOwner): IconLook =>
  (owner.icon ? iconLook(owner.icon) : null) ?? autoLook(owner)

/** Запись - как владелец значка. */
export const iconOwnerOf = (
  entry: Pick<SecretEntryView, 'kind' | 'icon' | 'title' | 'urls' | 'vars'>,
): IconOwner => ({
  kind: entry.kind,
  icon: entry.icon,
  title: entry.title,
  urls: entry.urls,
  vars: entry.vars.map((one) => one.name),
})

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

/** Группа записи - её соседи по папке или разделу без папки, по порядку, и она сама. */
export const groupIds = (entries: readonly SecretEntryView[], id: string): string[] => {
  const own = entries.find((entry) => entry.id === id)

  return entries
    .filter((entry) => entry.scope === own?.scope && entry.folder === own.folder)
    .map((entry) => entry.id)
}

/**
 * Записи раздела по папкам под поиск, в порядке главного процесса: как их расставили, остальные по
 * алфавиту (ADR 0292). Без поиска видны все папки, пустые тоже. С поиском - папки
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
  const isKnown = (entry: SecretEntryView) => own.some((folder) => folder.id === entry.folder)

  return {
    folders: own.flatMap((folder) => {
      const inside = inScope.filter((entry) => entry.folder === folder.id)
      const nameMatches = needle !== '' && folder.name.toLowerCase().includes(needle)
      const shown = nameMatches ? inside : inside.filter((entry) => matchesQuery(entry, query))

      return !needle || shown.length > 0 ? [{ folder, entries: shown }] : []
    }),
    loose: inScope.filter((entry) => !isKnown(entry) && matchesQuery(entry, query)),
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
