import type { CommandEntry, CommandOption } from '../slash.types'

/**
 * Команд у главного потока нет (как forConversation={false} в ACC): «/» в его поле - просто
 * знак, и подсказка над полем - только файлы по «@».
 */
export const NO_COMMANDS: readonly CommandEntry[] = []

/** Значений аргументов команд - тоже: команд нет. */
export const NO_ARGUMENTS: Readonly<Record<string, readonly CommandOption[]>> = {}
