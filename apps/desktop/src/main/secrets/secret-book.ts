import { randomUUID } from 'node:crypto'

import type { SecretUse } from '@shared/secrets'

import type { Vault } from '../storage/vault'
import { NODE_ID, newNodeId, TrackerClock } from '../tracker/tracker-clock'
import type { RecordField } from '../tracker/tracker-records'
import { fieldsOf } from '../tracker/tracker-records'
import type { SecretEntry, SecretFolder, SecretRecord, SecretRecordKind } from './secret-records'
import {
  entryOf,
  folderOf,
  sameSecrets,
  decodeSecret,
  encodeSecret,
  mergeSecrets,
  stampsOfSecret,
  FOLDER_RECORD_KIND,
  SECRET_RECORD_KIND,
} from './secret-records'

/** Ключ книги в файле хранилища: всё содержимое - одной строкой под шифром связки ключей. */
const BOOK_KEY = 'book'

/**
 * Версия книги на диске. 2 - с папками: книга версии 1 пропускала записи папок из облака, а
 * курсор уже ушёл за них, поэтому после обновления забор идёт с начала один раз.
 */
const BOOK_VERSION = 2

const SAVE_DELAY_MS = 300

/** Сколько использований помнить на запись: журнал для человека, а не архив. */
const USES_PER_ENTRY = 50

/** k - вид записи: нет - запись хранилища, `secret-folder` - папка. */
type StoredEntry = {
  f: Record<string, RecordField>
  rev: number
  dirty: boolean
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

type Entry = { record: SecretRecord; rev: number; dirty: boolean }

/** local - своя правка (её надо отправить), remote - из облака, uses - журнал этого компьютера. */
export type SecretBookChange = 'local' | 'remote' | 'uses'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const entriesOf = (raw: unknown): Map<string, Entry> => {
  const entries = new Map<string, Entry>()

  if (!isObject(raw)) return entries

  for (const [id, stored] of Object.entries(raw)) {
    if (!isObject(stored)) continue

    const kind = stored['k'] === FOLDER_RECORD_KIND ? FOLDER_RECORD_KIND : SECRET_RECORD_KIND

    entries.set(id, {
      record: { id, kind, fields: fieldsOf(stored['f']) },
      rev: typeof stored['rev'] === 'number' ? stored['rev'] : 0,
      dirty: stored['dirty'] === true,
    })
  }

  return entries
}

const usesOf = (raw: unknown): Record<string, SecretUse[]> => {
  if (!isObject(raw)) return {}

  return Object.fromEntries(
    Object.entries(raw).map(([id, list]) => [
      id,
      Array.isArray(list) ? (list.filter(isObject) as SecretUse[]) : [],
    ]),
  )
}

/**
 * Записи хранилища в памяти и в зашифрованном файле (Vault, safeStorage): открытым текстом на
 * диск не ложится ни строки, а без связки ключей книга ничего не пишет. Своя правка ставит полю
 * отметку часов и метку «не отправлено»; запись из облака сливается по полю. Устроена как книга
 * трекера (tracker-book.ts) - синхронизация берёт обе одним заходом (cloud-books.ts).
 */
export class SecretBook {
  readonly clock: TrackerClock
  private saving: ReturnType<typeof setTimeout> | null = null
  private writing: Promise<void> = Promise.resolve()
  private readonly listeners = new Set<(change: SecretBookChange) => void>()

  private constructor(
    private readonly vault: Vault,
    private readonly node: string,
    private readonly entries: Map<string, Entry>,
    private state: Pick<StoredBook, 'account' | 'cursor' | 'uses'>,
    now: () => number,
  ) {
    this.clock = new TrackerClock(node, now)

    for (const entry of entries.values()) {
      for (const stamp of stampsOfSecret(entry.record)) this.clock.observe(stamp)
    }
  }

  static load(vault: Vault, now: () => number = Date.now): SecretBook {
    let stored: Record<string, unknown> = {}

    try {
      const parsed = JSON.parse(vault.get(BOOK_KEY) ?? '{}') as unknown

      if (isObject(parsed)) stored = parsed
    } catch (error) {
      console.warn('[secrets] книга хранилища не разобралась', error)
    }

    const node =
      typeof stored['node'] === 'string' && NODE_ID.test(stored['node'])
        ? stored['node']
        : newNodeId()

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

  onChange(listener: (change: SecretBookChange) => void): () => void {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  /** Все записи, удалённые тоже (отметки удаления): кто читает, тот и отбирает живые. */
  all(): SecretEntry[] {
    return this.records(SECRET_RECORD_KIND).map(entryOf)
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
    const id = randomUUID()

    this.entries.set(id, { record: { id, kind, fields: {} }, rev: 0, dirty: true })
    this.write(id, values)

    return id
  }

  /**
   * Правка полей. Поле с тем же значением новой отметки не получает: пустая правка перебила бы
   * настоящую правку другого компьютера. Возвращает, поменялось ли что-то.
   */
  write(id: string, values: Record<string, unknown>): boolean {
    const entry = this.entries.get(id)

    if (!entry) return false

    let changed = false

    for (const [name, raw] of Object.entries(values)) {
      if (raw === undefined) continue

      const current = entry.record.fields[name]

      if (current && JSON.stringify(current[0]) === JSON.stringify(raw)) continue

      entry.record.fields[name] = [raw, this.clock.tick()]
      changed = true
    }

    if (changed) {
      entry.dirty = true
      this.changed('local')
    }

    return changed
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

  // --- облако -------------------------------------------------------------------------------

  get account(): string | null {
    return this.state.account
  }

  get cursor(): number {
    return this.state.cursor
  }

  set cursor(value: number) {
    this.state.cursor = value
    this.save()
  }

  get pending(): number {
    return [...this.entries.values()].filter((entry) => entry.dirty).length
  }

  outgoing(): { id: string; baseRev: number; text: string }[] {
    return [...this.entries.values()]
      .filter((entry) => entry.dirty)
      .map((entry) => ({
        id: entry.record.id,
        baseRev: entry.rev,
        text: encodeSecret(entry.record),
      }))
  }

  /** Облако приняло запись своей: новая версия; не правили, пока шёл запрос, - отправлена. */
  acknowledge(id: string, rev: number, text: string) {
    const entry = this.entries.get(id)

    if (!entry) return

    entry.rev = rev
    if (encodeSecret(entry.record) === text) entry.dirty = false
    this.save()
  }

  /** Записи из облака: свои (записи и папки хранилища) слить, чужие (трекер) пропустить. */
  absorb(pulled: { id: string; rev: number; text: string }[]) {
    let changed = false

    for (const item of pulled) {
      const remote = decodeSecret(item.id, item.text)

      if (!remote) continue

      const entry = this.entries.get(item.id)

      // Тот же id другим видом бывает только у битой записи: вид записи не меняется.
      if (entry && entry.record.kind !== remote.kind) continue

      for (const stamp of stampsOfSecret(remote)) this.clock.observe(stamp)

      const merged = entry ? mergeSecrets(entry.record, remote) : remote

      if (entry && sameSecrets(entry.record, merged) && entry.rev === item.rev && !entry.dirty)
        continue

      this.entries.set(item.id, {
        record: merged,
        rev: item.rev,
        dirty: !sameSecrets(merged, remote),
      })
      changed = true
    }

    if (changed) this.changed('remote')
    else this.save()
  }

  rebase(id: string, rev: number) {
    const entry = this.entries.get(id)

    if (!entry) return

    entry.rev = rev
    this.save()
  }

  /** Всё своё - к отправке заново, забор - с начала (другой аккаунт, облако из бэкапа). */
  restart() {
    for (const entry of this.entries.values()) {
      entry.rev = 0
      entry.dirty = true
    }

    this.state.cursor = 0
    this.changed('local')
  }

  switchAccount(account: string) {
    this.state.account = account
    this.restart()
  }

  /** Записать на диск сейчас (выход из IDE). */
  async flush() {
    if (this.saving) {
      clearTimeout(this.saving)
      this.saving = null
      this.persist()
    }

    await this.writing
  }

  private records(kind: SecretRecordKind): SecretRecord[] {
    return [...this.entries.values()]
      .map((entry) => entry.record)
      .filter((record) => record.kind === kind)
  }

  private changed(change: SecretBookChange) {
    this.save()

    for (const listener of this.listeners) listener(change)
  }

  private save() {
    if (this.saving) return

    this.saving = setTimeout(() => {
      this.saving = null
      this.persist()
    }, SAVE_DELAY_MS)
  }

  private persist() {
    // Без шифрования - ни строки на диск: записи живут в памяти до выхода, окно говорит об этом.
    if (!this.vault.available) return

    const records: Record<string, StoredEntry> = {}

    for (const [id, entry] of this.entries) {
      records[id] = {
        f: entry.record.fields,
        rev: entry.rev,
        dirty: entry.dirty,
        ...(entry.record.kind === FOLDER_RECORD_KIND ? { k: FOLDER_RECORD_KIND } : {}),
      }
    }

    const book: StoredBook = { version: BOOK_VERSION, node: this.node, ...this.state, records }

    this.writing = this.writing
      .then(() => this.vault.set(BOOK_KEY, JSON.stringify(book)))
      .catch((error: unknown) => console.warn('[secrets] книга хранилища не записалась', error))
  }
}
