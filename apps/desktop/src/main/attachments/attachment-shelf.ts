import { createHash, randomUUID } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import { rm, stat, chmod, mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { join, basename } from 'node:path'
import { pipeline } from 'node:stream/promises'

import type { AttachmentStatus } from '@shared/attachments'
import { isRecord } from '@shared/records'
import { DAY_MS } from '@shared/time-units'

import { JsonFile } from '../storage/json-file'

/** Запись полки: какой файл, для кого, что сказал проверяющий и чей это разговор. */
export type ShelfEntry = {
  id: string
  projectPath: string
  conversationId: string | null
  name: string
  /** Откуда скопирован: в отчёте модели и в карточке это не путь для отправки. */
  source: string
  bytes: number
  sha256: string
  what: string
  recipient: string
  status: AttachmentStatus
  verdict: string
  isAllowedByPerson: boolean
  /** Когда человек мог увидеть карточку с нынешним решением: его «отправь» считается после. */
  shownAt: number
}

/** Копии и записи старше этого уходят: сообщение давно отправлено, а место они занимают. */
const KEPT_MS = 30 * DAY_MS

const INDEX_FILE = 'index.json'
const PREVIEW_FILE = 'preview.jpg'
const CARD_FILE = 'card.txt'

const isEntry = (value: unknown): value is ShelfEntry =>
  isRecord(value) &&
  ['id', 'projectPath', 'name', 'sha256', 'what', 'recipient', 'verdict'].every(
    (key) => typeof value[key] === 'string',
  ) &&
  typeof value['shownAt'] === 'number' &&
  ['ready', 'refused', 'unchecked'].includes(String(value['status']))

/** Отпечаток содержимого: по нему видно, что копия та же, что проверяли. */
export const fingerprintOf = async (path: string): Promise<string> => {
  const hash = createHash('sha256')

  await pipeline(createReadStream(path), hash)

  return hash.digest('hex')
}

/**
 * Полка проверенных файлов (ADR 0302): копии в данных IDE, каждая в своей папке. Оригинал могут
 * переписать сразу после проверки - прикладывается всё равно то, что проверили: копия закрыта от
 * записи, а отпечаток сверяется перед каждой отправкой.
 */
export class AttachmentShelf {
  private readonly index: JsonFile<ShelfEntry[]>
  private entries: ShelfEntry[] = []

  private constructor(private readonly dir: string) {
    this.index = new JsonFile<ShelfEntry[]>(join(dir, INDEX_FILE), { mode: 0o600 })
  }

  static async open(dir: string, now: number = Date.now()): Promise<AttachmentShelf> {
    const shelf = new AttachmentShelf(dir)
    const stored = await shelf.index.read()

    shelf.entries = Array.isArray(stored) ? stored.filter(isEntry) : []
    await shelf.drop((entry) => now - entry.shownAt > KEPT_MS)

    return shelf
  }

  find(id: string): ShelfEntry | null {
    return this.entries.find((entry) => entry.id === id) ?? null
  }

  of(projectPath: string): ShelfEntry[] {
    return this.entries.filter((entry) => entry.projectPath === projectPath)
  }

  /** Папка записи: в ней работает проверяющий, и кроме файла там только его картинка. */
  folderOf(id: string): string {
    return join(this.dir, id)
  }

  pathOf(entry: Pick<ShelfEntry, 'id' | 'name'>): string {
    return join(this.folderOf(entry.id), 'file', entry.name)
  }

  previewPathOf(id: string): string {
    return join(this.folderOf(id), PREVIEW_FILE)
  }

  /** Скопировать файл на полку - без записи: её ещё проверят. Клон на APFS места не занимает. */
  async take(source: string): Promise<Pick<ShelfEntry, 'id' | 'name' | 'bytes' | 'sha256'>> {
    const entry = { id: randomUUID(), name: basename(source).normalize('NFC') }
    const path = this.pathOf(entry)

    await mkdir(join(this.folderOf(entry.id), 'file'), { recursive: true, mode: 0o700 })
    await copyFile(source, path, constants.COPYFILE_FICLONE)
    await chmod(path, 0o400)

    return { ...entry, bytes: (await stat(path)).size, sha256: await fingerprintOf(path) }
  }

  async keepPreview(id: string, preview: { page: Buffer; card: string }): Promise<void> {
    await writeFile(this.previewPathOf(id), preview.page, { mode: 0o600 })
    await writeFile(join(this.folderOf(id), CARD_FILE), preview.card, { mode: 0o600 })
  }

  /** Картинка для карточки; её нет - ''. */
  cardOf(id: string): Promise<string> {
    return readFile(join(this.folderOf(id), CARD_FILE), 'utf8').catch(() => '')
  }

  /** Картинка первой страницы, base64; её нет - null. */
  pageOf(id: string): Promise<string | null> {
    return readFile(this.previewPathOf(id), 'base64').catch(() => null)
  }

  async put(entry: ShelfEntry): Promise<void> {
    this.entries = [...this.entries.filter(({ id }) => id !== entry.id), entry]
    await this.index.write(this.entries)
  }

  /** Копия на месте и та же, что проверяли. */
  async isIntact(entry: ShelfEntry): Promise<boolean> {
    return (await fingerprintOf(this.pathOf(entry)).catch(() => '')) === entry.sha256
  }

  /** Убрать копию, до записи не дошедшую: секрет внутри или сбой посреди проверки. */
  async discard(id: string): Promise<void> {
    await rm(this.folderOf(id), { recursive: true, force: true })
  }

  /** Разговор удалён насовсем (ADR 0155): его файлы и слова о них - тоже. */
  forget(conversationIds: readonly string[]): Promise<void> {
    return this.drop(({ conversationId }) =>
      Boolean(conversationId && conversationIds.includes(conversationId)),
    )
  }

  private async drop(isGone: (entry: ShelfEntry) => boolean): Promise<void> {
    const gone = this.entries.filter(isGone)

    if (!gone.length) return

    this.entries = this.entries.filter((entry) => !gone.includes(entry))

    for (const { id } of gone) await this.discard(id).catch(() => undefined)

    await this.index.write(this.entries)
  }
}
