import { isRecord } from '@shared/records'

import type { JsonFile } from '../storage/json-file'
import type { CloudBook } from './cloud-books'
import { nodeOf } from './edit-clock'
import type { UploadLink } from './file-sync'
import { SyncBook } from './sync-book'
import type { SyncEntry, SyncState } from './sync-book'
import type { SyncRecord, RecordField } from './sync-records'
import { fieldsOf } from './sync-records'

/**
 * Книга облака без своих правил (ADR 0278): записи и сколько частей файлов ушло с этого компьютера.
 * На ней стоят книги, которым хватает общей синхронизации, - артефакты и общие настройки. У трекера и
 * хранилища свои форматы файла, они наследуют SyncBook сами.
 */
type StoredRecord<K extends string> = {
  k: K
  f: Record<string, RecordField>
  rev: number
  dirty: boolean
  here?: true
}

export type StoredBook<K extends string = string> = {
  version: 1
  node: string
  account: string | null
  cursor: number
  records: Record<string, StoredRecord<K>>
  uploads: Record<string, UploadLink>
  keepsOwn?: true
}

type BookState = SyncState & { uploads: Record<string, UploadLink>; keepsOwn: boolean }

const entriesOf = <K extends string>(value: unknown, kinds: readonly K[]) => {
  const entries = new Map<string, SyncEntry<K>>()
  if (!isRecord(value)) return entries

  for (const [id, raw] of Object.entries(value)) {
    const kind = isRecord(raw) ? kinds.find((one) => one === raw['k']) : undefined
    if (!kind || !isRecord(raw)) continue

    entries.set(id, {
      record: { id, kind, fields: fieldsOf(raw['f']) },
      rev: typeof raw['rev'] === 'number' && raw['rev'] >= 0 ? raw['rev'] : 0,
      dirty: raw['dirty'] !== false,
      ...(raw['here'] === true && { here: true }),
    })
  }

  return entries
}

const uploadsOf = (value: unknown): Record<string, UploadLink> =>
  isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(
          (pair): pair is [string, UploadLink] =>
            isRecord(pair[1]) &&
            typeof pair[1]['account'] === 'string' &&
            typeof pair[1]['sent'] === 'number',
        ),
      )
    : {}

export class RecordBook<K extends string> extends SyncBook<K, BookState> {
  private constructor(
    private readonly file: JsonFile<StoredBook<K>>,
    private readonly node: string,
    entries: Map<string, SyncEntry<K>>,
    state: BookState,
    kinds: readonly K[],
    private readonly label: string,
    private readonly leavesWithAccount: boolean,
    private readonly parentField: string | null,
    now: () => number,
  ) {
    super(entries, state, kinds, node, now)
  }

  static async load<K extends string>(setup: {
    file: JsonFile<StoredBook<K>>
    kinds: readonly K[]
    label: string
    /** Записи принадлежат аккаунту, а не этому компьютеру: в другой аккаунт они не переезжают. */
    leavesWithAccount?: boolean
    /** Поле с id родителя: с ним запись вместе остаётся на этом компьютере. Нет - записи сами по себе. */
    parentField?: string
    now?: () => number
  }): Promise<RecordBook<K>> {
    const raw = await setup.file.read()
    const stored = isRecord(raw) ? raw : {}
    const node = nodeOf(stored['node'])
    const book = new RecordBook<K>(
      setup.file,
      node,
      entriesOf(stored['records'], setup.kinds),
      {
        account: typeof stored['account'] === 'string' ? stored['account'] : null,
        cursor:
          typeof stored['cursor'] === 'number' && stored['cursor'] >= 0 ? stored['cursor'] : 0,
        uploads: uploadsOf(stored['uploads']),
        keepsOwn: stored['keepsOwn'] === true,
      },
      setup.kinds,
      setup.label,
      setup.leavesWithAccount ?? false,
      setup.parentField ?? null,
      setup.now ?? Date.now,
    )

    if (stored['node'] !== node) book.save()

    return book
  }

  records(kind?: K): SyncRecord<K>[] {
    const all = [...this.entries.values()].map((entry) => entry.record)

    return kind ? all.filter((record) => record.kind === kind) : all
  }

  get(id: string): SyncRecord<K> | undefined {
    return this.entries.get(id)?.record
  }

  /** Новая запись; silent - пачка правок кончается одним commit. */
  create(
    kind: K,
    values: Record<string, unknown>,
    options: { id?: string; silent?: boolean } = {},
  ) {
    return this.add(kind, values, options.silent ?? false, options.id)
  }

  /** Сообщить о пачке тихих правок разом: одна перерисовка и одна отправка вместо десятка. */
  commit() {
    this.changed('local')
  }

  upload(fileId: string): UploadLink | null {
    return this.state.uploads[fileId] ?? null
  }

  setUpload(fileId: string, link: UploadLink | null) {
    if (link) this.state.uploads[fileId] = link
    else delete this.state.uploads[fileId]

    this.save()
  }

  override switchAccount(account: string, keepHere?: (book: CloudBook) => boolean) {
    if (this.leavesWithAccount && !this.belongsTo(account)) {
      this.entries.clear()
      this.state.keepsOwn = keepHere?.(this) ?? false
    }
    super.switchAccount(account, keepHere)
  }

  /**
   * При входе человек оставил своё здесь (ADR 0276), а записей, на которых это можно пометить, в книге
   * аккаунта нет: выбор помнит книга, пока её владелец с ним не сойдётся.
   */
  get keepsOwn(): boolean {
    return this.state.keepsOwn
  }

  settleOwn() {
    this.state.keepsOwn = false
    this.save()
  }

  /** Другой аккаунт или облако из бэкапа частей не знает: файлы уходят туда снова. */
  override restart() {
    this.state.uploads = {}
    super.restart()
  }

  protected override linksOf(entry: SyncEntry<K>): string[] {
    const parent = this.parentField && entry.record.fields[this.parentField]?.[0]

    return typeof parent === 'string' ? [parent] : []
  }

  protected snapshot() {
    const records: Record<string, StoredRecord<K>> = {}

    for (const [id, entry] of this.entries) {
      records[id] = {
        k: entry.record.kind,
        f: entry.record.fields,
        rev: entry.rev,
        dirty: entry.dirty,
        ...(entry.here && { here: true }),
      }
    }

    const value: StoredBook<K> = {
      version: 1,
      node: this.node,
      account: this.state.account,
      cursor: this.state.cursor,
      records,
      uploads: this.state.uploads,
      ...(this.state.keepsOwn && { keepsOwn: true }),
    }

    return { write: () => this.file.write(value), label: this.label }
  }
}
