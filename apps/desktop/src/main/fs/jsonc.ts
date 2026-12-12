/**
 * Проход по тексту JSON вне строк: строка копируется целиком (с экранированием), остальное
 * решает visit - что дописать и сколько знаков пропустить. «//» в адресе и «,]» внутри строки -
 * части строк, правка JSONC их не трогает.
 */
const outsideStrings = (text: string, visit: (at: number) => [string, number]): string => {
  let out = ''
  let at = 0

  while (at < text.length) {
    if (text.charAt(at) === '"') {
      const string = /"(?:[^"\\]|\\.)*"?/y

      string.lastIndex = at

      const found = string.exec(text)?.[0] ?? '"'

      out += found
      at += found.length
    } else {
      const [kept, skip] = visit(at)

      out += kept
      at += skip
    }
  }

  return out
}

const withoutComments = (text: string): string =>
  outsideStrings(text, (at) => {
    const pair = text.slice(at, at + 2)

    if (pair === '//') {
      const end = text.indexOf('\n', at)

      return ['', (end < 0 ? text.length : end) - at]
    }

    if (pair === '/*') {
      const end = text.indexOf('*/', at + 2)

      return ['', (end < 0 ? text.length : end + 2) - at]
    }

    return [text.charAt(at), 1]
  })

/** Висячая запятая - перед `}` или `]` через одни пробелы (комментарии уже убраны). */
const withoutTrailingCommas = (text: string): string =>
  outsideStrings(text, (at) =>
    text.charAt(at) === ',' && /^\s*[}\]]/.test(text.slice(at + 1, at + 200))
      ? ['', 1]
      : [text.charAt(at), 1],
  )

/**
 * JSON с комментариями и висячими запятыми - как пишут tsconfig и opencode.jsonc. Один разбор на
 * IDE: синонимы путей редактора и харнесс OpenCode (ADR 0185). Битый текст - null.
 */
export const parseJsonc = (text: string): unknown => {
  try {
    return JSON.parse(withoutTrailingCommas(withoutComments(text))) as unknown
  } catch {
    return null
  }
}
