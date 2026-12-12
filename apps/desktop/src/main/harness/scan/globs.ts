/** Собранные маски: одна маска - одно выражение на всё время работы IDE. */
const compiled = new Map<string, RegExp>()

const SPECIAL = /[.+^$()|[\]\\]/

/**
 * Маска правила (`src/**\/*.ts`, `*.{ts,tsx}`) - регулярным выражением. path.matchesGlob
 * разбирает маску заново на каждый вызов, а правила проекта проверяются по тысячам файлов на
 * каждом скане - это были сотни миллисекунд. `**` - любые папки, `*` и `?` - внутри одного
 * имени, `{a,b}` - варианты.
 */
const toRegExp = (glob: string): RegExp => {
  let source = ''
  let depth = 0

  for (let at = 0; at < glob.length; at += 1) {
    const char = glob.charAt(at)

    if (char === '*' && glob.charAt(at + 1) === '*') {
      const slash = glob.charAt(at + 2) === '/'

      source += slash ? '(?:.*/)?' : '.*'
      at += slash ? 2 : 1
    } else if (char === '*') source += '[^/]*'
    else if (char === '?') source += '[^/]'
    else if (char === '{') {
      source += '(?:'
      depth += 1
    } else if (char === '}' && depth > 0) {
      source += ')'
      depth -= 1
    } else if (char === ',' && depth > 0) source += '|'
    else source += SPECIAL.test(char) ? `\\${char}` : char
  }

  return new RegExp(`^${source}$`)
}

/** Подходит ли путь (от корня проекта, через «/») под маску; «./» в начале маски не важен. */
export const matchesGlob = (path: string, glob: string): boolean => {
  const clean = glob.trim().replace(/^\.\//, '')
  let pattern = compiled.get(clean)

  if (!pattern) {
    pattern = toRegExp(clean)
    compiled.set(clean, pattern)
  }

  return pattern.test(path)
}
