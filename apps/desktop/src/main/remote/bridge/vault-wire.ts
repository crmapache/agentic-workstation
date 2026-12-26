import type { SecretsView, SecretEntryView } from '@shared/secrets'
import { awaitsValues } from '@shared/secrets'

import type {
  VaultWire,
  VaultEntryWire,
} from '@agentic-workstation/remote-protocol/vault-wire-types'

import type { Redact } from './fit'
import { asIs, sizeOf, redactStrings } from './fit'
import { READ_BUDGET } from './reads-fit'

/**
 * Записи хранилища телефону (ADR 0260): из вида окна, где секретов и так нет, - только то, что
 * видит и ИИ (логин, сайты, открытые поля), и отметки «заполнено». Скрытое поле едет пустым: его
 * значение - секрет, как пароль.
 */
const entryWire = (
  entry: SecretEntryView,
  folders: ReadonlyMap<string, string>,
): VaultEntryWire => ({
  id: entry.id,
  scope: entry.scope,
  folder: entry.folder ? (folders.get(entry.folder) ?? '') : '',
  kind: entry.kind,
  title: entry.title,
  urls: [...entry.urls],
  username: entry.username,
  hasPassword: entry.hasPassword,
  hasTotp: entry.hasTotp,
  hasNote: entry.hasNote,
  fields: entry.fields.map((field) => ({
    id: field.id,
    name: field.name,
    hidden: field.hidden,
    filled: field.filled ?? field.value !== '',
    value: field.hidden ? '' : field.value,
  })),
  vars: entry.vars.map(({ id, name, filled }) => ({ id, name, filled })),
  access: entry.access,
  usedAt: entry.usedAt,
  waiting: awaitsValues(entry),
})

/**
 * Записи проекта и общие: ждущие человека первыми, дальше по имени. Порядок окна здесь не годится:
 * он свой у каждой папки (ADR 0292), а у телефона один список на все. Не влезло в кадр - отпадают
 * последние, и cut говорит об этом: телефон не делает вид, что записей нет.
 */
export const vaultWire = (
  view: SecretsView,
  budget: number = READ_BUDGET,
  redact: Redact = asIs,
): VaultWire => {
  const folders = new Map(view.folders.map((folder) => [folder.id, folder.name]))
  const entries = view.entries
    .map((entry) => entryWire(entry, folders))
    .sort(
      (a, b) =>
        Number(b.waiting) - Number(a.waiting) ||
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
    )
  const clean = redactStrings(entries, redact) as VaultEntryWire[]
  const kept = [...clean]

  while (kept.length > 0 && sizeOf({ available: true, entries: kept, cut: true }) > budget)
    kept.pop()

  return { available: view.available, entries: kept, cut: kept.length < clean.length }
}
