import { z } from 'zod'

import { ID, PROJECT_KEY } from './command-fields'

/** Пределы значений - те же, что у формы окна (SECRET_LIMITS), чтобы отказ пришёл до набора. */
export const VAULT_VALUE_MAX = { username: 500, password: 4_096, totp: 500, note: 20_000 } as const

const FIELD_VALUE = z.string().max(4_096)

/** Значение своего поля или переменной записи - по id, который назвала IDE. */
const NAMED_VALUES = z.array(z.object({ id: ID, value: FIELD_VALUE })).max(100)

/**
 * Хранилище секретов с телефона (ADR 0260): посмотреть записи и вписать значения, которые попросил
 * ИИ. Секретные значения идут только к IDE: прочитать их телефон не может - ни пароля, ни кода 2FA, ни
 * заметки. Завести и удалить запись, её сайты, папки и доступ ИИ - за столом (или просьбой к ИИ).
 *
 * - vault.list - записи проекта и общие: что заполнено, без самих значений.
 * - vault.fill - вписать значения. Названо только то, что меняют: остальное остаётся как было,
 *   пустую строку IDE не принимает - стереть секрет с телефона нельзя.
 */
export const VAULT_ARGS = {
  'vault.list': z.object({ projectKey: PROJECT_KEY }),
  'vault.fill': z.object({
    projectKey: PROJECT_KEY,
    entryId: ID,
    username: z.string().min(1).max(VAULT_VALUE_MAX.username).optional(),
    password: z.string().min(1).max(VAULT_VALUE_MAX.password).optional(),
    totp: z.string().min(1).max(VAULT_VALUE_MAX.totp).optional(),
    note: z.string().min(1).max(VAULT_VALUE_MAX.note).optional(),
    fields: NAMED_VALUES.default([]),
    vars: NAMED_VALUES.default([]),
  }),
} as const

export const VAULT_LIMITS: Readonly<Record<keyof typeof VAULT_ARGS, number>> = {
  'vault.list': 30,
  'vault.fill': 10,
}
