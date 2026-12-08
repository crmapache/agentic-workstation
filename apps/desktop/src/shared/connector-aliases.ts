import type { ConnectorKind } from './connectors'

/**
 * Алиасы коннектора (ADR 0152): короткие имена, которыми человек называет коннектор в чате
 * («сделай через CU», «заведи в AW задачу»). Модель получает их в пояснении сервера и по ним
 * понимает, о каком коннекторе речь. Регистр не важен: «CU» и «cu» - одно имя.
 */

/** Своих алиасов у коннектора не больше стольких: пара коротких имён, а не список слов. */
export const CONNECTOR_ALIASES_MAX = 10

/** Длина одного алиаса: короткое имя, а не фраза. */
export const CONNECTOR_ALIAS_MAX = 32

/**
 * Зашитые алиасы встроенных коннекторов: так их называет владелец - сама IDE, показ, компьютер,
 * браузер и хранилище секретов. Их нельзя убрать или поменять, только добавить свои рядом.
 */
export const BUILT_IN_ALIASES: Partial<Record<ConnectorKind, readonly string[]>> = {
  workstation: ['IDE', 'ADE', 'AW'],
  walkthrough: ['WT'],
  computer: ['CU'],
  browser: ['BU'],
  vault: ['V'],
}

export const builtInAliasesOf = (kind: ConnectorKind): readonly string[] =>
  BUILT_IN_ALIASES[kind] ?? []

/** Ключ сравнения: без регистра, лишних пробелов и пробелов по краям. */
export const aliasKey = (alias: string): string =>
  alias.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/** Поле «через запятую» в список имён, как их написал человек (точка с запятой - тоже граница). */
export const splitAliases = (text: string): string[] =>
  text
    .split(/[,;，]/)
    .map((alias) => alias.trim().replace(/\s+/g, ' '))
    .filter(Boolean)

/** Список имён одной строкой для поля: «cu, комп». */
export const joinAliases = (aliases: readonly string[]): string => aliases.join(', ')

/** Чей алиас: ключ имени → id коннектора, у которого оно уже есть (свои и зашитые). */
export type AliasOwners = ReadonlyMap<string, string>

type WithAliases = { id: string; kind: ConnectorKind; aliases: readonly string[] }

/** Имена всех коннекторов, кроме except: одно имя - один коннектор. */
export const aliasOwners = (connectors: readonly WithAliases[], except: string): AliasOwners => {
  const owners = new Map<string, string>()

  for (const connector of connectors) {
    if (connector.id === except) continue

    for (const alias of [...builtInAliasesOf(connector.kind), ...connector.aliases]) {
      owners.set(aliasKey(alias), connector.id)
    }
  }

  return owners
}

/**
 * Разбор своих алиасов: что записать (kept) и что отброшено - уже у другого коннектора (taken,
 * с его id), длиннее CONNECTOR_ALIAS_MAX (tooLong), сверх CONNECTOR_ALIASES_MAX (tooMany).
 * Повторы и зашитые имена этого же коннектора уходят молча: они и так есть.
 */
export type SortedAliases = {
  kept: string[]
  taken: { alias: string; owner: string }[]
  tooLong: string[]
  tooMany: boolean
}

export const sortAliases = (
  aliases: readonly string[],
  builtIn: readonly string[],
  owners: AliasOwners = new Map(),
): SortedAliases => {
  const seen = new Set(builtIn.map(aliasKey))
  const sorted: SortedAliases = { kept: [], taken: [], tooLong: [], tooMany: false }

  for (const alias of aliases) {
    const key = aliasKey(alias)
    const owner = owners.get(key)

    if (!key || seen.has(key)) continue

    seen.add(key)

    if (owner) sorted.taken.push({ alias: alias.trim(), owner })
    else if (key.length > CONNECTOR_ALIAS_MAX) sorted.tooLong.push(alias.trim())
    else if (sorted.kept.length >= CONNECTOR_ALIASES_MAX) sorted.tooMany = true
    else sorted.kept.push(alias.trim().replace(/\s+/g, ' '))
  }

  return sorted
}

/** Те же ли это имена в том же порядке - не записывать впустую: запись переподключает сервер. */
export const sameAliases = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((alias, index) => alias === b[index])
