/**
 * Командная строка Windows - аргументами, по правилам CommandLineToArgvW, по которым её
 * разбирает и сам Chrome. Первый аргумент (программа) - до пробела или в кавычках, без
 * экранирования; дальше 2n обратных слэшей перед кавычкой - n слэшей и кавычка-граница,
 * 2n+1 - n слэшей и сама кавычка, "" внутри кавычек - кавычка.
 */
export const splitWindowsCommandLine = (line: string): string[] => {
  const text = line.trimStart()
  const quotedProgram = text.startsWith('"')
  const programEnd = quotedProgram ? text.indexOf('"', 1) : text.search(/\s/)
  const args = [
    programEnd < 0
      ? text.slice(quotedProgram ? 1 : 0)
      : text.slice(quotedProgram ? 1 : 0, programEnd),
  ]
  let index = programEnd < 0 ? text.length : programEnd + (quotedProgram ? 1 : 0)

  let current: string | null = null
  let quoted = false

  while (index < text.length) {
    const char = text[index] as string

    if (/\s/.test(char) && !quoted) {
      if (current !== null) args.push(current)

      current = null
      index += 1
      continue
    }

    current ??= ''

    if (char === '\\') {
      let slashes = 0

      while (text[index] === '\\') {
        slashes += 1
        index += 1
      }

      if (text[index] === '"') {
        current += '\\'.repeat(Math.floor(slashes / 2))

        if (slashes % 2 === 1) {
          current += '"'
          index += 1
        }
      } else {
        current += '\\'.repeat(slashes)
      }

      continue
    }

    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        current += '"'
        index += 2
        continue
      }

      quoted = !quoted
      index += 1
      continue
    }

    current += char
    index += 1
  }

  if (current !== null) args.push(current)

  return args
}

/**
 * Аргумент для командной строки Windows - так, чтобы splitWindowsCommandLine (и Chrome) прочли
 * его обратно тем же: без пробелов и кавычек - как есть, иначе в кавычках, слэши перед кавычкой
 * и в конце удвоены, кавычка внутри - через слэш.
 */
export const quoteWindowsArg = (arg: string): string => {
  if (arg && !/[\s"]/.test(arg)) return arg

  let quoted = '"'
  let slashes = 0

  for (const char of arg) {
    if (char === '\\') {
      slashes += 1
      continue
    }

    if (char === '"') {
      quoted += '\\'.repeat(slashes * 2 + 1) + '"'
    } else {
      quoted += '\\'.repeat(slashes) + char
    }

    slashes = 0
  }

  return `${quoted}${'\\'.repeat(slashes * 2)}"`
}
