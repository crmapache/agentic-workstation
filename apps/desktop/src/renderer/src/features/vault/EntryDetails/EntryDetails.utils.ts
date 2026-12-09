import type { SecretRun } from './EntryDetails.types'

/** Код 2FA для глаз - двумя половинами: «123 456», «1234 5678». Нечётный - как есть. */
export const totpLabel = (code: string): string =>
  code.length % 2 === 0 && code.length >= 6
    ? `${code.slice(0, code.length / 2)} ${code.slice(code.length / 2)}`
    : code

/** Сколько мс до момента; прошёл - ноль. Срок кода 2FA: когда брать следующий. */
export const msUntil = (at: number): number => Math.max(0, at - Date.now())

/** Род знака секрета: цифра, буква (и пробел - его не красим) или всё остальное - спецсимвол. */
const kindOf = (char: string): SecretRun['kind'] =>
  /\p{Nd}/u.test(char) ? 'digit' : /[\p{L}\p{M}\s]/u.test(char) ? 'letter' : 'symbol'

/**
 * Открытый секрет кусками одного рода знаков - для глаз: O и 0, l и 1, | и I различимы цветом.
 * Знаки - по кодовым точкам, а не единицам UTF-16: эмодзи не рвётся пополам.
 */
export const secretRuns = (value: string): SecretRun[] => {
  const runs: SecretRun[] = []
  let at = 0

  for (const char of value) {
    const kind = kindOf(char)
    const last = runs.at(-1)

    if (last?.kind === kind) last.text += char
    else runs.push({ kind, text: char, at })

    at += char.length
  }

  return runs
}
