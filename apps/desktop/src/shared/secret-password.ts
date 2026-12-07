/**
 * Генератор паролей хранилища (ADR 0168): один код у окна (кнопка в форме) и у главного
 * процесса (ИИ заводит аккаунт, не видя пароля). Случайность даёт тот, кто зовёт: в окне -
 * crypto.getRandomValues, в главном процессе - crypto.randomInt.
 */

export type PasswordRecipe = { length: number; digits: boolean; symbols: boolean }

export const DEFAULT_PASSWORD_RECIPE: PasswordRecipe = { length: 20, digits: true, symbols: true }

export const PASSWORD_LENGTH = { min: 8, max: 64 } as const

// Без похожих знаков (l, I, O, 0, 1): пароль иногда читают глазами и вводят руками.
const LOWER = 'abcdefghijkmnopqrstuvwxyz'
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const DIGITS = '23456789'
// Знаки, которые принимают почти все формы и которые не ломают строку оболочки в кавычках.
const SYMBOLS = '!#%*+-=?@^_'

/** Случайное целое от 0 до below - 1 без перекоса. */
export type RandomBelow = (below: number) => number

/**
 * Пароль по рецепту: в нём есть знак каждого выбранного набора, остальное - из всех наборов
 * разом, порядок перемешан.
 */
export const generatePassword = (recipe: PasswordRecipe, random: RandomBelow): string => {
  const length = Math.min(PASSWORD_LENGTH.max, Math.max(PASSWORD_LENGTH.min, recipe.length))
  const sets = [
    LOWER,
    UPPER,
    ...(recipe.digits ? [DIGITS] : []),
    ...(recipe.symbols ? [SYMBOLS] : []),
  ]
  const all = sets.join('')
  const pick = (set: string) => set[random(set.length)] ?? ''
  const chars = [...sets.map(pick)]

  while (chars.length < length) chars.push(pick(all))

  // Перемешать (Фишер - Йетс): знаки обязательных наборов не стоят в начале.
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const other = random(index + 1)
    const current = chars[index] ?? ''

    chars[index] = chars[other] ?? ''
    chars[other] = current
  }

  return chars.join('')
}
