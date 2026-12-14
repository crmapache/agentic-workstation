/**
 * Подсказка «/» в поле, как в терминале и в ACC: список сужается по мере набора и исчезает, как
 * только строка перестала быть командой. Одно правило у поля окна IDE и поля телефона.
 */

/** Что набрано после «/»; пробел - имя кончилось, null - строка уже не про команду. */
export const slashQuery = (head: string): string | null => {
  if (!head.startsWith('/')) return null

  const rest = head.slice(1)

  return /\s/.test(rest) ? null : rest
}

/**
 * Команды по набранному: сначала начинающиеся с него - это и ищут, набирая первые буквы, потом
 * содержащие. nameOf - имя команды без «/»: у окна и телефона записи команд разные.
 */
export const matchCommands = <T>(
  commands: readonly T[],
  query: string,
  nameOf: (command: T) => string,
  limit: number,
): T[] => {
  const needle = query.toLowerCase()

  if (!needle) return commands.slice(0, limit)

  const starts = commands.filter((command) => nameOf(command).toLowerCase().startsWith(needle))
  const contains = commands.filter((command) => {
    const name = nameOf(command).toLowerCase()

    return !name.startsWith(needle) && name.includes(needle)
  })

  return [...starts, ...contains].slice(0, limit)
}

/** Значения аргумента команды, начинающиеся с набранного. valueOf - значение записи стороны. */
export const matchArguments = <T>(
  options: readonly T[],
  query: string,
  valueOf: (option: T) => string,
  limit: number,
): T[] => {
  const needle = query.toLowerCase()

  return options
    .filter((option) => valueOf(option).toLowerCase().startsWith(needle))
    .slice(0, limit)
}
