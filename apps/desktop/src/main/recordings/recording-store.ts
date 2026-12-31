import { rm, open, stat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import type { Recording, RecordingsUsage } from '@shared/recordings'
import { RECORDING_READ_MAX } from '@shared/recordings'
import { isRecord } from '@shared/records'
import { DAY_MS } from '@shared/time-units'

import type { TrackMap } from '@agentic-workstation/live-view/track'

import { JsonFile } from '../storage/json-file'

/** Запись в указателе. Файл с кадрами и карта отрезков - в её папке. */
export type StoredRecording = Omit<Recording, 'isAvailable'> & {
  conversationId: string
  /** Сессия провайдера: разговор, открытый из истории, получает новую вкладку, а сессия та же. */
  sessionId: string
  bytes: number
  /** Файл убран: срок или место. Строка остаётся, чтобы карточка сказала «недоступна». */
  isGone: boolean
}

/** Записи старше уходят: к работе месячной давности возвращаются по словам, а не по кино. */
export const KEPT_MS = 30 * DAY_MS

/** Все записи вместе - не больше этого: дальше уходят старые. Число - в справке настроек и политике сайта. */
export const KEPT_BYTES = 12 * 1024 * 1024 * 1024

/** Сколько строк помнить вместе с убранными. */
const KEPT_ROWS = 3000

const INDEX_FILE = 'index.json'
const TRACK_FILE = 'track.awr'
const MAP_FILE = 'map.json'

const isStored = (value: unknown): value is StoredRecording =>
  isRecord(value) &&
  ['id', 'projectPath', 'anchor', 'conversationId', 'sessionId', 'title', 'host'].every(
    (key) => typeof value[key] === 'string',
  ) &&
  ['startedAt', 'durationMs', 'bytes'].every((key) => typeof value[key] === 'number') &&
  Array.isArray(value['sources'])

const isMap = (value: unknown): value is TrackMap =>
  isRecord(value) && typeof value['bytes'] === 'number' && Array.isArray(value['segments'])

const viewOf = ({
  id,
  projectPath,
  anchor,
  sources,
  title,
  host,
  startedAt,
  durationMs,
  poster,
  isGone,
}: StoredRecording): Recording => ({
  id,
  projectPath,
  anchor,
  sources,
  title,
  host,
  startedAt,
  durationMs,
  poster: isGone ? null : poster,
  isAvailable: !isGone,
})

const isOfChat = (
  row: StoredRecording,
  conversationIds: readonly string[],
  sessionId: string,
): boolean =>
  conversationIds.includes(row.conversationId) || (sessionId !== '' && row.sessionId === sessionId)

/**
 * Записи работы ИИ на диске этой машины (ADR 0311): указатель и папка на запись. Срок и общее место
 * ограничены; убранная запись оставляет строку - карточка в ленте говорит, что её больше нет.
 */
export class RecordingStore {
  /** Записи проекта поменялись: окну и телефону - новый список. */
  onChange: (projectPath: string) => void = () => undefined
  private readonly index: JsonFile<StoredRecording[]>
  private rows: StoredRecording[] = []

  private constructor(
    private readonly dir: string,
    private readonly now: () => number,
  ) {
    this.index = new JsonFile<StoredRecording[]>(join(dir, INDEX_FILE), { mode: 0o600 })
  }

  static async open(dir: string, now: () => number = Date.now): Promise<RecordingStore> {
    const store = new RecordingStore(dir, now)
    const stored = await store.index.read()

    store.rows = Array.isArray(stored) ? stored.filter(isStored) : []
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await store.sweepOrphans()
    await store.trim()

    return store
  }

  /** Записи проекта для ленты. */
  of(projectPath: string): Recording[] {
    return this.rows.filter((row) => row.projectPath === projectPath).map(viewOf)
  }

  /** Записи одного разговора - телефону; открытого из истории узнаёт сессия. */
  ofChat(conversationId: string, sessionId: string): Recording[] {
    return this.rows.filter((row) => isOfChat(row, [conversationId], sessionId)).map(viewOf)
  }

  /** Чей проект; записи нет - null. */
  projectOf(id: string): string | null {
    return this.rows.find((row) => row.id === id)?.projectPath ?? null
  }

  usage(): RecordingsUsage {
    const kept = this.rows.filter((row) => !row.isGone)

    return { count: kept.length, bytes: kept.reduce((sum, { bytes }) => sum + bytes, 0) }
  }

  /** Файл кадров записи - и новой, которой в указателе ещё нет. */
  pathOf(id: string): string {
    return join(this.folderOf(id), TRACK_FILE)
  }

  /** Записана до конца: карта - рядом с кадрами, строка - в указатель. */
  async add(row: StoredRecording, map: TrackMap): Promise<void> {
    await writeFile(join(this.folderOf(row.id), MAP_FILE), JSON.stringify(map), { mode: 0o600 })
    this.rows = [...this.rows, row]
    await this.trim()
    await this.save([row.projectPath])
  }

  /** Записи нет в указателе: слишком короткая или оборвалась. */
  async discard(id: string): Promise<void> {
    await rm(this.folderOf(id), { recursive: true, force: true })
  }

  /** Карта отрезков; файла нет - null, и карточка дальше говорит, что запись недоступна. */
  async map(id: string): Promise<TrackMap | null> {
    const row = this.rows.find((one) => one.id === id)

    if (!row || row.isGone) return null

    try {
      const map: unknown = JSON.parse(await readFile(join(this.folderOf(id), MAP_FILE), 'utf8'))
      const { size } = await stat(this.pathOf(id))

      if (isMap(map) && size >= map.bytes) return map
    } catch {
      // Папку стёрли мимо IDE или файл не читается - ниже он отмечается пропавшим.
    }

    await this.lose([row])

    return null
  }

  /** Кусок файла записи; её нет или место не то - null. */
  async read(id: string, from: number, to: number): Promise<Uint8Array | null> {
    const row = this.rows.find((one) => one.id === id)
    const isSane =
      Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to - from <= RECORDING_READ_MAX

    if (!row || row.isGone || !isSane || to <= from) return null

    const file = await open(this.pathOf(id)).catch(() => null)

    if (!file) return null

    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(to - from), 0, to - from, from)

      return buffer.subarray(0, bytesRead)
    } finally {
      await file.close()
    }
  }

  /** Человек удалил запись: ни файла, ни карточки. */
  delete(id: string): Promise<void> {
    return this.drop((row) => row.id === id)
  }

  clear(): Promise<void> {
    return this.drop(() => true)
  }

  /** Разговор удалён насовсем (ADR 0155): его записи - тоже. */
  forgetChat(conversationIds: readonly string[], sessionId: string): Promise<void> {
    return this.drop((row) => isOfChat(row, conversationIds, sessionId))
  }

  private folderOf(id: string): string {
    return join(this.dir, id)
  }

  /** Файл пропал сам: строка остаётся, карточка скажет «недоступна». */
  private async lose(rows: readonly StoredRecording[]): Promise<void> {
    if (!rows.length) return

    const ids = new Set(rows.map(({ id }) => id))

    this.rows = this.rows.map((row) => (ids.has(row.id) ? { ...row, isGone: true, bytes: 0 } : row))

    for (const id of ids) await this.discard(id).catch(() => undefined)

    await this.save(rows.map(({ projectPath }) => projectPath))
  }

  private async drop(isGone: (row: StoredRecording) => boolean): Promise<void> {
    const gone = this.rows.filter(isGone)

    if (!gone.length) return

    this.rows = this.rows.filter((row) => !gone.includes(row))

    for (const { id } of gone) await this.discard(id).catch(() => undefined)

    await this.save(gone.map(({ projectPath }) => projectPath))
  }

  private async save(projects: readonly string[]): Promise<void> {
    await this.index.write(this.rows)

    for (const projectPath of new Set(projects)) this.onChange(projectPath)
  }

  /** Срок вышел или место кончилось - уходят старые; лишние строки - тоже. */
  private async trim(): Promise<void> {
    const since = this.now() - KEPT_MS
    const lost: StoredRecording[] = []
    let bytes = 0

    this.rows = [...this.rows].sort((a, b) => a.startedAt - b.startedAt).slice(-KEPT_ROWS)

    for (const row of [...this.rows].reverse()) {
      if (row.isGone) continue

      bytes += row.bytes
      if (row.startedAt < since || bytes > KEPT_BYTES) lost.push(row)
    }

    await this.lose(lost)
  }

  /** Папки без строки: IDE оборвалась посреди записи. */
  private async sweepOrphans(): Promise<void> {
    const known = new Set(this.rows.filter((row) => !row.isGone).map(({ id }) => id))
    const folders = await readdir(this.dir, { withFileTypes: true }).catch(() => [])

    for (const folder of folders) {
      if (folder.isDirectory() && !known.has(folder.name)) await this.discard(folder.name)
    }
  }
}
