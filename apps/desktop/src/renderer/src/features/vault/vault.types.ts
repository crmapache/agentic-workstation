import type { SecretsCode } from '@shared/secrets'

/**
 * Какое окно открыто на виде Vault: запись (чтение и правка) или новая. Путь проекта - чтобы
 * окно, открытое в одном проекте, не встало поверх другого.
 */
export type VaultPanel =
  { kind: 'entry'; projectPath: string; id: string } | { kind: 'new'; projectPath: string }

/** Что сказать в подвале окна записи: секрет в буфере до clearsAt или отказ главного процесса. */
export type VaultNotice =
  { kind: 'copied'; clearsAt: number } | { kind: 'failed'; code: SecretsCode }

/** Итог действия над записью: удалось или код отказа, на который у окна есть текст. */
export type VaultResult = { ok: true; id: string | null } | { ok: false; code: SecretsCode }
