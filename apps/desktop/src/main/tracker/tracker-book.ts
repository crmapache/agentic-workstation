import { isRecord } from '@shared/records'
import type { TrackerSendCode } from '@shared/tracker'

import { nodeOf } from '../cloud/edit-clock'
import { SyncBook } from '../cloud/sync-book'
import type { SyncEntry } from '../cloud/sync-book'
import type { RecordField } from '../cloud/sync-records'
import type { JsonFile } from '../storage/json-file'
import { runsOf, entriesOf, stringsOf, uploadsOf, autoRunsOf } from './tracker-book-parse'
import type { RecordKind, TrackerRecord } from './tracker-records'
import { RECORD_KINDS } from './tracker-records'

/**
 * Карточка, отправленная в очередь сценариев на этом компьютере. settled - итог уже учтён; due -
 * срок карточки при отправке (dueKey): повторяющуюся, которую за время прогона отметили руками,
 * сделанный прогон второй раз не сдвигает. placeholder - карточка ушла пометкой (без сценария,
 * ADR 0105): сделанной её очередь не отмечает, а в ту же очередь второй раз она не встаёт.
 */
export type RunLink = {
  queueId: string
  itemId: string
  sentAt: number
  settled: boolean
  due: string | null
  placeholder?: boolean
}

/**
 * Запуск карточки в срок на этом компьютере (ADR 0103): в какой папке проекта, на какой срок
 * карточка уже ушла (firedFor - срок словами, «2026-11-21 09:30») и почему отказала отправка.
 */
export type AutoRunLink = {
  projectPath: string
  firedFor: string | null
  failure: TrackerSendCode | null
}

/**
 * Отправка файла комментария в облако с этого компьютера (ADR 0236): в какой аккаунт и сколько
 * частей уже принято. Оборванная отправка продолжается со следующей части; другой аккаунт - заново.
 */
export type UploadLink = { account: string; sent: number }

export type StoredEntry = {
  k: RecordKind
  f: Record<string, RecordField>
  rev: number
  dirty: boolean
}

/**
 * Файл трекера в userData: записи с версией облака и отметкой «не отправлено», курсор забора,
 * метка компьютера для часов. Привязки проектов IDE, прогоны карточек, запуск в срок и отправка
 * файлов комментариев - только этого компьютера: пути, очереди и файлы на другом свои.
 */
export type StoredTracker = {
  version: 1
  node: string
  /** Аккаунт облака, к которому относятся версии и курсор: другой ключ - всё заново. */
  account: string | null
  cursor: number
  records: Record<string, StoredEntry>
  bindings: Record<string, string>
  runs: Record<string, RunLink>
  autoRuns: Record<string, AutoRunLink>
  uploads: Record<string, UploadLink>
}

type TrackerState = Omit<StoredTracker, 'version' | 'node' | 'records'>

/**
 * Записи трекера в памяти и на диске - книга облака (cloud/sync-book.ts): своя правка ставит
 * полю отметку часов и метку «не отправлено», запись из облака сливается по полю. Здесь - виды
 * доски, формат файла и то, что только этого компьютера: привязки проектов, прогоны карточек и
 * запуск в срок. Каждая перемена зовёт слушателей: сервис перерисовывает доски, облако отправляет.
 */
export class TrackerBook extends SyncBook<RecordKind, TrackerState> {
  private constructor(
    private readonly file: JsonFile<StoredTracker>,
    private readonly node: string,
    entries: Map<string, SyncEntry<RecordKind>>,
    state: TrackerState,
    now: () => number,
  ) {
    super(entries, state, RECORD_KINDS, node, now)
  }

  static async load(file: JsonFile<StoredTracker>, now: () => number = Date.now) {
    const raw = await file.read()
    const stored = isRecord(raw) ? raw : {}
    const node = nodeOf(stored.node)
    const book = new TrackerBook(
      file,
      node,
      entriesOf(stored.records),
      {
        account: typeof stored.account === 'string' ? stored.account : null,
        cursor: typeof stored.cursor === 'number' && stored.cursor >= 0 ? stored.cursor : 0,
        bindings: stringsOf(stored.bindings),
        runs: runsOf(stored.runs),
        autoRuns: autoRunsOf(stored.autoRuns),
        uploads: uploadsOf(stored.uploads),
      },
      now,
    )

    if (stored.node !== node) book.save()

    return book
  }

  records(): TrackerRecord[] {
    return [...this.entries.values()].map((entry) => entry.record)
  }

  get(id: string): TrackerRecord | undefined {
    return this.entries.get(id)?.record
  }

  /** Новая запись; возвращает её id. id - свой у файла комментария: под ним лежат его байты. */
  create(kind: RecordKind, values: Record<string, unknown>, id?: string): string {
    return this.add(kind, values, false, id)
  }

  /** Сообщить о пачке тихих правок разом: одна перерисовка вместо десятка. */
  commit() {
    this.changed('local')
  }

  // --- только этот компьютер ----------------------------------------------------------------

  binding(projectPath: string): string | null {
    return this.state.bindings[projectPath] ?? null
  }

  bind(projectPath: string, spaceId: string) {
    this.state.bindings[projectPath] = spaceId
    this.save()
  }

  bindings(): Record<string, string> {
    return { ...this.state.bindings }
  }

  runs(): Record<string, RunLink> {
    return { ...this.state.runs }
  }

  setRun(cardId: string, link: RunLink | null) {
    if (link) this.state.runs[cardId] = link
    else delete this.state.runs[cardId]

    this.changed('remote')
  }

  autoRuns(): Record<string, AutoRunLink> {
    return { ...this.state.autoRuns }
  }

  /**
   * Запуск в срок: включить, отметить срок и отказ или выключить (null). Только на диск -
   * перерисовку зовёт тот, кто менял.
   */
  setAutoRun(cardId: string, link: AutoRunLink | null) {
    if (link) this.state.autoRuns[cardId] = link
    else delete this.state.autoRuns[cardId]

    this.save()
  }

  /** Сколько частей файла и в какой аккаунт уже ушло отсюда; null - не отправлялся. */
  upload(fileId: string): UploadLink | null {
    return this.state.uploads[fileId] ?? null
  }

  /** Отметить принятую часть (или убрать отметку - null). Только на диск, без перерисовки. */
  setUpload(fileId: string, link: UploadLink | null) {
    if (link) this.state.uploads[fileId] = link
    else delete this.state.uploads[fileId]

    this.save()
  }

  /**
   * Всё заново - и файлы тоже: другой аккаунт или облако, поднятое из бэкапа, не знает частей,
   * отправленных до того, и файлы этого компьютера уходят туда снова (повтор части места не
   * добавляет).
   */
  override restart() {
    this.state.uploads = {}
    super.restart()
  }

  protected snapshot() {
    const records: Record<string, StoredEntry> = {}

    for (const [id, entry] of this.entries) {
      records[id] = {
        k: entry.record.kind,
        f: entry.record.fields,
        rev: entry.rev,
        dirty: entry.dirty,
      }
    }

    const stored: StoredTracker = { version: 1, node: this.node, ...this.state, records }

    return { write: () => this.file.write(stored), label: 'tracker' }
  }
}
