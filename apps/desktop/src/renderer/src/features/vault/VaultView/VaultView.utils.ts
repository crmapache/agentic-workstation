import type { SecretEntryView } from '@shared/secrets'

import { firstHost } from '../vault.utils'

/**
 * Строка под именем на плитке: у логина - логин, а без него сайт; у ключей API - имена
 * переменных; у заметки - ничего (её текст секретный).
 */
export const tileDescription = (entry: SecretEntryView): string => {
  if (entry.kind === 'env') return entry.vars.map((one) => one.name).join(', ')
  if (entry.kind === 'note') return ''

  return entry.username || firstHost(entry) || ''
}

/** Сайт в нижней строке плитки - когда строку выше занял логин. */
export const tileHost = (entry: SecretEntryView): string | null =>
  entry.kind === 'login' && entry.username ? firstHost(entry) : null
