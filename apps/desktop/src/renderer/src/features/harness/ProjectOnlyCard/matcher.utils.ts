import { ANY, MATCHER_NAMES_MAX } from './matcher.constants'
import type { MatcherGroup, MatcherCursor } from './matcher.types'

/** Имена, которые подходят под кусок условия; null - словами его не сказать. */
type Names = string[] | null

const peek = ({ text, at }: MatcherCursor): string => text.charAt(at)

const take = (cursor: MatcherCursor): string => {
  const sign = peek(cursor)

  cursor.at += 1

  return sign
}

/** `[-_]` - один из знаков: для имени хватает первого. Диапазон и отрицание - не список имён. */
const readClass = (cursor: MatcherCursor): Names => {
  const end = cursor.text.indexOf(']', cursor.at)
  const signs = end < 0 ? '' : cursor.text.slice(cursor.at, end)

  cursor.at = end + 1

  return !signs || /^\^|\\|\w-\w/.test(signs) ? null : [signs.charAt(0)]
}

const readGroup = (cursor: MatcherCursor): Names => {
  if (cursor.text.startsWith('?:', cursor.at)) cursor.at += 2

  const names = readChoice(cursor)

  return take(cursor) === ')' ? names : null
}

const readAtom = (cursor: MatcherCursor): Names => {
  const sign = take(cursor)

  switch (sign) {
    case '^':
    case '$':
      return ['']
    case '(':
      return readGroup(cursor)
    case '[':
      return readClass(cursor)
    case '.':
      return /[*+]/.test(peek(cursor)) && take(cursor) ? [ANY] : null
    case '\\':
      return /\W/.test(peek(cursor)) ? [take(cursor)] : null
    case '*':
    case '+':
    case '?':
    case '{':
      return null
    default:
      return [sign]
  }
}

/** Необязательный кусок имя не меняет: `(collaboration)?spawn_agent` - это `spawn_agent`. */
const readRepeated = (cursor: MatcherCursor): Names => {
  const atom = readAtom(cursor)

  if (/[+{]/.test(peek(cursor))) return null
  if (!/[*?]/.test(peek(cursor))) return atom

  take(cursor)

  return atom && ['']
}

const readBranch = (cursor: MatcherCursor): Names => {
  let names = ['']

  while (cursor.at < cursor.text.length && !/[|)]/.test(peek(cursor))) {
    const next = readRepeated(cursor)

    if (!next || names.length * next.length > MATCHER_NAMES_MAX) return null

    names = names.flatMap((head) => next.map((tail) => head + tail))
  }

  return names
}

/** Варианты через `|` до конца условия или до скобки, которая закрывает группу. */
function readChoice(cursor: MatcherCursor): Names {
  const all: string[] = []

  for (;;) {
    const names = readBranch(cursor)

    if (!names || all.length + names.length > MATCHER_NAMES_MAX) return null

    all.push(...names)

    if (peek(cursor) !== '|') return all

    take(cursor)
  }
}

const groupsOf = (names: readonly string[]): MatcherGroup[] => {
  const groups = new Map<string | null, string[]>()

  for (const name of names) {
    const [, server = null, tool = ANY] = /^mcp__(.+?)(?:__(.+))?$/.exec(name) ?? [name, null, name]
    const known = groups.get(server) ?? []

    groups.set(server, known.includes(tool) ? known : [...known, tool])
  }

  return [...groups].map(([server, tools]) => ({
    server,
    names: server !== null && tools.includes(ANY) ? [] : tools,
  }))
}

/**
 * Условие хука словами (ADR 0320): регулярка вида `^(Bash|mcp__github__(get|list))$` - именами
 * инструментов по серверам. Пустой список - условия нет, хук срабатывает всегда. null - правило
 * списком имён не сказать (классы знаков, повторы), его показывают как есть.
 */
export const matcherGroups = (matcher: string): MatcherGroup[] | null => {
  if (matcher === '' || matcher === ANY) return []

  const cursor: MatcherCursor = { text: matcher, at: 0 }
  const names = readChoice(cursor)

  if (!names || cursor.at < matcher.length || names.includes('')) return null

  return names.includes(ANY) ? [] : groupsOf(names)
}
