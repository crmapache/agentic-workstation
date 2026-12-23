import type { DatabaseSync, StatementSync } from 'node:sqlite'

import { FILE_PART_BYTES } from '@agentic-workstation/cloud-protocol/api'
import type { PartPool, PutPartResponse } from '@agentic-workstation/cloud-protocol/api'

import type { Bucket } from './bucket.ts'
import type { Row } from './db.ts'
import { num } from './db.ts'
import type { PartFiles } from './part-files.ts'
import { pathOf } from './part-files.ts'
import { Refusal } from './replies.ts'
import type { Space } from './space.ts'

/** id файла из id его части: `<файл>.<номер>`. */
export const fileOf = (part: string): string => part.slice(0, part.lastIndexOf('.'))

/**
 * Части файлов аккаунтов (ADR 0236): байты шифром файлами на диске, а id и размер - в базе. Части
 * не записи: у них нет версий, забор их не видит и ждущих они не будят. Файл комментария не
 * меняется, поэтому повторная часть с тем же id - повтор отправки после обрыва, а не правка.
 *
 * База и диск держатся вместе так: при записи сначала файл, потом строка в той же транзакции -
 * не принятая база убирает новый файл; при удалении сначала строка, потом файл. Копию в бакет
 * (ADR 0277) кладёт следом Mirror: запись от него не зависит, а чтение идёт в бакет, когда части на
 * диске уже нет. Строка без файла и без копии читается как «части нет».
 *
 * Части заводят только аккаунты с записями: аккаунт появляется с первой принятой записью
 * (records.ts), и ключ без досок не займёт место сервера скриншотами.
 */
export class Parts {
  private readonly db: DatabaseSync
  private readonly files: PartFiles
  private readonly bucket: Bucket | null
  private readonly space: Space
  private readonly now: () => number
  private readonly account: StatementSync
  private readonly sizeOf: StatementSync
  private readonly upsert: StatementSync
  private readonly drop: StatementSync
  private readonly grow: StatementSync
  private readonly partsOf: StatementSync
  private readonly toTrash: StatementSync

  constructor(
    db: DatabaseSync,
    files: PartFiles,
    space: Space,
    now = Date.now,
    bucket: Bucket | null = null,
  ) {
    this.db = db
    this.files = files
    this.bucket = bucket
    this.space = space
    this.now = now
    this.account = db.prepare('SELECT 1 AS found FROM accounts WHERE key = ?')
    this.sizeOf = db.prepare('SELECT size, pool, remote FROM parts WHERE account = ? AND id = ?')
    this.upsert = db.prepare(
      'INSERT INTO parts (account, id, size, pool, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (account, id) DO UPDATE SET size = excluded.size, created_at = excluded.created_at, remote = 0, local = 1',
    )
    this.drop = db.prepare('DELETE FROM parts WHERE account = ? AND id = ?')
    this.grow = db.prepare(
      'UPDATE accounts SET part_bytes = part_bytes + ?, artifact_bytes = artifact_bytes + ? WHERE key = ?',
    )
    this.toTrash = db.prepare('INSERT OR IGNORE INTO part_trash (path, added_at) VALUES (?, ?)')
    // id части - `<файл>.<номер>`: от «файл.» до следующего за точкой знака, без LIKE с его «_».
    this.partsOf = db.prepare(
      "SELECT id, size FROM parts WHERE account = ? AND id >= ? || '.' AND id < ? || '/'",
    )
  }

  /**
   * Положить часть (или заменить ту же). Место аккаунта считается разницей с прежней частью:
   * повтор отправки той же части полный аккаунт не упирает в потолок. Нет аккаунта - not-found,
   * сверх потолка - account-full; в обоих случаях на диске ничего не остаётся.
   */
  put(key: string, id: string, bytes: Buffer, pool: PartPool = 'files'): PutPartResponse {
    const owner = fileOf(id)
    // Что успело случиться до сбоя: замыкание транзакции правит поля, а не переменные.
    const done = { existed: false, placed: false }

    try {
      this.transaction(() => {
        const account = this.account.get(key) as Row | undefined

        if (!account) throw new Refusal('not-found', 'No such account: push a record first.')

        const held = this.sizeOf.get(key, id) as Row | undefined
        const grown = bytes.length - num(held, 'size')

        done.existed = held !== undefined
        this.space.check(key, 'parts', grown, this.space.promisedTo(key, owner))
        this.files.write(key, id, bytes, () => {
          this.upsert.run(key, id, bytes.length, pool, this.now())
          // Повтор части чужим видом учёт не путает: вид задаёт первая запись части.
          this.addBytes(key, grown, held?.['pool'] ?? pool)
          this.space.spend(key, owner, grown)
        })
        done.placed = true
      })
    } catch (error) {
      // База не приняла новую часть, а файл уже на месте - убрать, иначе он лежал бы мимо учёта
      // места. Заменённую часть не вернуть, но это повтор той же части: размер тот же.
      if (done.placed && !done.existed) this.files.remove(key, id)

      throw error
    }

    return { id, size: bytes.length }
  }

  /**
   * Байты части; null - у этого аккаунта такой нет (чужие части отсюда не видны). Сначала диск
   * сервера, старые части - из бакета.
   */
  async get(key: string, id: string): Promise<Buffer | null> {
    if (this.sizeOf.get(key, id) === undefined) return null

    return this.files.read(key, id) ?? (await this.bucket?.get(pathOf(key, id))) ?? null
  }

  /**
   * Удалить части аккаунта; сколько из них было. Нет такой - не ошибка: IDE повторяет удаление
   * после обрыва. Части другого аккаунта с теми же id не трогаются - ищутся только свои.
   */
  remove(key: string, ids: readonly string[]): number {
    const gone: string[] = []

    this.transaction(() => {
      for (const id of ids) {
        const held = this.sizeOf.get(key, id) as Row | undefined

        if (!held) continue

        this.drop.run(key, id)
        if (num(held, 'remote') === 1) this.toTrash.run(pathOf(key, id), this.now())
        this.addBytes(key, -num(held, 'size'), held['pool'])
        gone.push(id)
      }
    })

    // Файлы - после базы: сбой посреди удаления оставит лишний файл, а не строку без файла.
    for (const id of gone) this.files.remove(key, id)

    return gone.length
  }

  /**
   * Занять место под файл до первой части. Файл, начатый раньше и брошенный, считается с тем, что
   * уже лежит: догрузить его можно с места обрыва. Ответ - сколько байт уже здесь.
   */
  reserve(key: string, file: string, bytes: number): number {
    let held = 0

    this.transaction(() => {
      if (!this.account.get(key))
        throw new Refusal('not-found', 'No such account: push a record first.')

      held = this.filesParts(key, file).reduce((sum, part) => sum + part.size, 0)
      this.space.reserve(key, file, bytes, held)
    })

    return held
  }

  /**
   * Лежит ли файл целиком и ровными частями: публичный файл отдаётся по смещению, и часть длиннее
   * положенного выдала бы гостю больше байт, чем обещано в заголовке.
   */
  isWhole(key: string, file: string, size: number): boolean {
    const held = new Map(this.filesParts(key, file).map((part) => [part.id, part.size]))
    const count = Math.max(1, Math.ceil(size / FILE_PART_BYTES))

    return (
      held.size === count &&
      Array.from({ length: count }, (_, index) => index).every(
        (index) =>
          held.get(`${file}.${index}`) ===
          Math.min(FILE_PART_BYTES, size - index * FILE_PART_BYTES),
      )
    )
  }

  /** Части, чьи id начинаются так: всё, что принадлежит одной публичной странице. */
  idsWith(key: string, prefix: string): string[] {
    return this.db
      .prepare('SELECT id FROM parts WHERE account = ? AND substr(id, 1, ?) = ?')
      .all(key, prefix.length, prefix)
      .map((row) => String(row['id']))
  }

  /** Убрать файлы, которые не догрузились в срок: их место возвращается человеку целиком. */
  sweep(): number {
    const late = this.space.expired()

    for (const { account, file } of late) {
      this.remove(
        account,
        this.filesParts(account, file).map((part) => part.id),
      )
      this.space.release(account, file)
    }

    return late.length
  }

  /**
   * Все части аккаунта, который удаляют: с диска сразу, из бакета - следом. Зовётся до удаления
   * строк: пути частей в бакете знает только база.
   */
  forget(key: string): void {
    this.db
      .prepare('SELECT id FROM parts WHERE account = ? AND remote = 1')
      .all(key)
      .forEach((row) => this.toTrash.run(pathOf(key, String(row['id'])), this.now()))
    this.files.removeAll(key)
  }

  private filesParts(key: string, file: string): { id: string; size: number }[] {
    return (this.partsOf.all(key, file, file) as Row[]).map((row) => ({
      id: String(row['id']),
      size: num(row, 'size'),
    }))
  }

  private addBytes(key: string, bytes: number, pool: unknown) {
    if (bytes !== 0) this.grow.run(bytes, pool === 'artifacts' ? bytes : 0, key)
  }

  private transaction(work: () => void) {
    this.db.exec('BEGIN IMMEDIATE')

    try {
      work()
      this.db.exec('COMMIT')
    } catch (error) {
      // Неудачный COMMIT мог уже откатить транзакцию сам.
      if (this.db.isTransaction) this.db.exec('ROLLBACK')

      throw error
    }
  }
}
