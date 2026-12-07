import type { SecretsCode, SecretScope } from '@shared/secrets'

import type { SecretState } from './EntryForm.types'

/** Где видна запись - варианты выбора по порядку: свой проект, потом все. */
export const SECRET_SCOPES: readonly SecretScope[] = ['project', 'everywhere']

/** Вариант «без папки» в выборе папки: id папки пустым не бывает. */
export const NO_FOLDER = ''

/** Секрет, которого не трогали: у сохранённого значит «оставить», у нового - «нет». */
export const UNTOUCHED: SecretState = { text: '', removed: false }

/** Секрет, который человек стёр кнопкой Remove: уйдёт пустой строкой. */
export const REMOVED: SecretState = { text: '', removed: true }

/**
 * Отказ главного процесса, у которого есть своё поле: текст встаёт под ним. Остальные коды -
 * строкой в подвале окна.
 */
export const CODE_FIELDS: Partial<Record<SecretsCode, 'title' | 'sites' | 'totp'>> = {
  badTitle: 'title',
  badUrl: 'sites',
  badTotp: 'totp',
}

/** Сколько разных значений у 32-битного случайного числа - от него считается выборка без перекоса. */
export const UINT32_RANGE = 2 ** 32
