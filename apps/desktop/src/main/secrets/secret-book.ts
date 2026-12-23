import { isRecord } from '@shared/records'
import type { SecretUse } from '@shared/secrets'

import { nodeOf } from '../cloud/edit-clock'
import { SyncBook } from '../cloud/sync-book'
import type { SyncEntry } from '../cloud/sync-book'
import type { RecordField } from '../cloud/sync-records'
import { fieldsOf } from '../cloud/sync-records'
import type { Vault } from '../storage/vault'
import type { SecretEntry, SecretFolder, SecretRecord, SecretRecordKind } from './secret-records'
import {
  entryOf,
  folderOf,
  FOLDER_RECORD_KIND,
  SECRET_RECORD_KIND,
  SECRET_RECORD_KINDS,
} from './secret-records'

/** Ключ книги в файле хранилища: всё содержимое - одной строкой под шифром связки ключей. */
const BOOK_KEY = 'book'

/**
 * Версия книги на диске. 2 - с папками: книга версии 1 пропускала записи папок из облака, а
 * курсор уже ушёл за них, поэтому после обновления забор идёт с начала один раз.
 */
const BOOK_VERSION = 2

/** Сколько использований помнить на запись: журнал для человека, а не архив. */
const USES_PER_ENTRY = 50

/** k - вид записи: нет - запись хранилища, `secret-folder` - папка. */
type StoredEntry = {
  f: Record<string, RecordField>
  rev: number
  dirty: boolean
  /** Оставлена только на этом компьютере (ADR 0276). */
  here?: true
  k?: typeof FOLDER_RECORD_KIND
}

/** Книга на диске: записи с версией облака, курсор, метка компьютера и журнал использований. */
type StoredBook = {
  version: typeof BOOK_VERSION
  node: string
  account: string | null
  cursor: number
  records: Record<string, StoredEntry>
  /** Только этот компьютер: кто и куда подставлял запись. В облако не уходит. */
  uses: Record<string, SecretUse[]>
}

type SecretState = Pick<StoredBook, 'account' | 'cursor' | 'uses'>

/** Своя перемена книги сверх облачных: uses - журнал этого компьютера, в облако не уходит. */
type UsesChange = 'uses'

const entriesOf = (raw: unknown): Map<string, SyncEntry<SecretRecordKind>> => {
  const entries = new Map<string, SyncEntry<SecretRecordKind>>()

  if (!isRecord(raw)) return entries

  for (const [id, stored] of Object.entries(raw)) {
    if (!isRecord(stored)) continue

    const kind = stored['k'] === FOLDER_RECORD_KIND ? FOLDER_RECORD_KIND : SECRET_RECORD_KIND

    entries.set(id, {
      record: { id, kind, fields: fieldsOf(stored['f']) },
      rev: typeof stored['rev'] === 'number' ? stored['rev'] : 0,
      dirty: stored['dirty'] === true,
      ...(stored['here'] === true && { here: true }),
    })
  }

  return entries
}

const usesOf = (raw: unknown): Record<string, SecretUse[]> => {
  if (!isRecord(raw)) return {}

  return Object.fromEntries(
    Object.entries(raw).map(([id, list]) => [
      id,
      Array.isArray(list) ? (list.filter(isRecord) as SecretUse[]) : [],
    ]),
  )
}

/**
 * Записи хранилища в памяти и в зашифрованном файле (Vault, safeStorage): открытым текстом на
 * диск не ложится ни строки, а без связки ключей книга ничего не пишет. Книга облака
 * (cloud/sync-book.ts), как трекер: своя правка ставит полю отметку часов и метку «не
 * отправлено», запись из облака сливается по полю; синхронизация берёт обе книги одним заходом
 * (cloud-books.ts). Здесь - виды записей хранилища, формат файла и журнал использований.
 */
export class SecretBook extends SyncBook<SecretRecordKind, SecretState, UsesChange> {
  private constructor(
    private readonly vault: Vault,
    private readonly node: string,
    entries: Map<string, SyncEntry<SecretRecordKind>>,
    state: SecretState,
    now: () => number,
  ) {
    super(entries, state, SECRET_RECORD_KINDS, node, now)
  }

  static load(vault: Vault, now: () => number = Date.now): SecretBook {
    let stored: Record<string, unknown> = {}

    try {
      const parsed = JSON.parse(vault.get(BOOK_KEY) ?? '{}') as unknown

      if (isRecord(parsed)) stored = parsed
    } catch (error) {
      console.warn('[secrets] книга хранилища не разобралась', error)
    }

    const node = nodeOf(stored['node'])

    return new SecretBook(
      vault,
      node,
      entriesOf(stored['records']),
      {
        account: typeof stored['account'] === 'string' ? stored['account'] : null,
        cursor:
          stored['version'] === BOOK_VERSION &&
          typeof stored['cursor'] === 'number' &&
          stored['cursor'] >= 0
            ? stored['cursor']
            : 0,
        uses: usesOf(stored['uses']),
      },
      now,
    )
  }

  /** Можно ли писать: без шифрования связки ключей - нет. */
  get available(): boolean {
    return this.vault.available
  }

  /** Все записи, удалённые тоже (отметки удаления): кто читает, тот и отбирает живые. */
  all(): SecretEntry[] {
    return this.records(SECRET_RECORD_KIND).map(entryOf)
  }

  /** Сколько живых записей хранилища на этом компьютере. */
  get aliveCount(): number {
    return this.all().filter((entry) => !entry.deleted).length
  }

  /** Все папки, удалённые тоже. */
  folders(): SecretFolder[] {
    return this.records(FOLDER_RECORD_KIND).map(folderOf)
  }

  get(id: string): SecretEntry | null {
    const entry = this.entries.get(id)

    return entry?.record.kind === SECRET_RECORD_KIND ? entryOf(entry.record) : null
  }

  /** Новая запись хранилища или папка; values - её поля. */
  create(values: Record<string, unknown>, kind: SecretRecordKind = SECRET_RECORD_KIND): string {
    return this.add(kind, values)
  }

  uses(id: string): SecretUse[] {
    return [...(this.state.uses[id] ?? [])]
  }

  /** Использование записи - в журнал этого компьютера, новые первыми. */
  addUse(id: string, use: SecretUse) {
    this.state.uses[id] = [use, ...(this.state.uses[id] ?? [])].slice(0, USES_PER_ENTRY)
    this.changed('uses')
  }

  forgetUses(id: string) {
    delete this.state.uses[id]
    this.save()
  }

  private records(kind: SecretRecordKind): SecretRecord[] {
    return [...this.entries.values()]
      .map((entry) => entry.record)
      .filter((record) => record.kind === kind)
  }

  protected snapshot() {
    // Без шифрования - ни строки на диск: записи живут в памяти до выхода, окно говорит об этом.
    if (!this.vault.available) return null

    const records: Record<string, StoredEntry> = {}

    for (const [id, entry] of this.entries) {
      records[id] = {
        f: entry.record.fields,
        rev: entry.rev,
        dirty: entry.dirty,
        ...(entry.here && { here: true }),
        ...(entry.record.kind === FOLDER_RECORD_KIND ? { k: FOLDER_RECORD_KIND } : {}),
      }
    }

    const book: StoredBook = { version: BOOK_VERSION, node: this.node, ...this.state, records }

    return { write: () => this.vault.set(BOOK_KEY, JSON.stringify(book)), label: 'secrets' }
  }
}
