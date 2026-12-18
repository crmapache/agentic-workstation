import { createHash } from 'node:crypto'
import { rmSync, mkdirSync, renameSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync, StatementSync } from 'node:sqlite'

import type { PutPartResponse } from '@agentic-workstation/cloud-protocol/api'

import type { Row } from './db.ts'
import { num } from './db.ts'
import { Refusal } from './replies.ts'

/**
 * Папка частей в папке данных. Снимок базы (backup.ts) её не берёт: скрипт бэкапа на сервере
 * копирует её сам, байты в ней уже шифр.
 */
export const PARTS_DIR = 'parts'

/**
 * Папка частей аккаунта - 32 знака hex от sha256 ключа: ключ аккаунта в пути не лежит (имена
 * папок видны в листинге и в бэкапе), а base64url ключа на диске без учёта регистра (том на
 * macOS в разработке) склеил бы два аккаунта в одну папку.
 */
export const accountDirOf = (key: string): string =>
  createHash('sha256').update(key).digest('hex').slice(0, 32)

export type PartLimits = {
  /** Потолок суммы длин частей одного аккаунта. */
  maxAccountPartBytes: number
}

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

/**
 * Части файлов аккаунтов (ADR 0236): байты шифром файлами на диске, а id и размер - в базе. Части
 * не записи: у них нет версий, забор их не видит и ждущих они не будят. Файл комментария не
 * меняется, поэтому повторная часть с тем же id - повтор отправки после обрыва, а не правка.
 *
 * База и диск держатся вместе так: при записи сначала файл, потом строка в той же транзакции -
 * не принятая база убирает новый файл; при удалении сначала строка, потом файл. Строка без файла
 * (база и папка частей подняты из бэкапов разного часа) читается как «части нет».
 *
 * Части заводят только аккаунты с записями: аккаунт появляется с первой принятой записью
 * (records.ts), и ключ без досок не займёт место сервера скриншотами.
 */
export class Parts {
  private readonly db: DatabaseSync
  private readonly root: string
  private readonly limits: PartLimits
  private readonly now: () => number
  private readonly account: StatementSync
  private readonly sizeOf: StatementSync
  private readonly upsert: StatementSync
  private readonly drop: StatementSync
  private readonly grow: StatementSync

  constructor(db: DatabaseSync, dataDir: string, limits: PartLimits, now = Date.now) {
    this.db = db
    this.root = join(dataDir, PARTS_DIR)
    this.limits = limits
    this.now = now
    this.account = db.prepare('SELECT part_bytes FROM accounts WHERE key = ?')
    this.sizeOf = db.prepare('SELECT size FROM parts WHERE account = ? AND id = ?')
    this.upsert = db.prepare(
      'INSERT INTO parts (account, id, size, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (account, id) DO UPDATE SET size = excluded.size',
    )
    this.drop = db.prepare('DELETE FROM parts WHERE account = ? AND id = ?')
    this.grow = db.prepare('UPDATE accounts SET part_bytes = part_bytes + ? WHERE key = ?')
  }

  /**
   * Положить часть (или заменить ту же). Место аккаунта считается разницей с прежней частью:
   * повтор отправки той же части полный аккаунт не упирает в потолок. Нет аккаунта - not-found,
   * сверх потолка - account-full; в обоих случаях на диске ничего не остаётся.
   */
  put(key: string, id: string, bytes: Buffer): PutPartResponse {
    const dir = join(this.root, accountDirOf(key))
    const file = join(dir, id)
    // Рядом с частью, в той же папке: rename там атомарен, читатель видит прежнюю часть или
    // новую целиком. Точка в начале - имя не по форме id, за часть его не примут.
    const temp = join(dir, `.${id}.tmp`)
    // Что успело случиться до сбоя: замыкание транзакции правит поля, а не переменные.
    const done = { existed: false, placed: false }

    try {
      this.transaction(() => {
        const account = this.account.get(key) as Row | undefined

        if (!account) throw new Refusal('not-found', 'No such account: push a record first.')

        const held = this.sizeOf.get(key, id) as Row | undefined
        const grown = bytes.length - num(held, 'size')

        done.existed = held !== undefined
        this.checkRoom(num(account, 'part_bytes'), grown)
        mkdirSync(dir, { recursive: true })
        writeFileSync(temp, bytes)
        this.upsert.run(key, id, bytes.length, this.now())
        this.grow.run(grown, key)
        renameSync(temp, file)
        done.placed = true
      })
    } catch (error) {
      rmSync(temp, { force: true })
      // База не приняла новую часть, а файл уже на месте - убрать, иначе он лежал бы мимо учёта
      // места. Заменённую часть не вернуть, но это повтор той же части: размер тот же.
      if (done.placed && !done.existed) rmSync(file, { force: true })

      throw error
    }

    return { id, size: bytes.length }
  }

  /** Байты части; null - у этого аккаунта такой нет (чужие части отсюда не видны). */
  get(key: string, id: string): Buffer | null {
    if (this.sizeOf.get(key, id) === undefined) return null

    try {
      return readFileSync(join(this.root, accountDirOf(key), id))
    } catch (error) {
      if (isMissing(error)) return null

      throw error
    }
  }

  /**
   * Удалить части аккаунта; сколько из них было. Нет такой - не ошибка: IDE повторяет удаление
   * после обрыва. Части другого аккаунта с теми же id не трогаются - ищутся только свои.
   */
  remove(key: string, ids: readonly string[]): number {
    const gone: string[] = []

    this.transaction(() => {
      let freed = 0

      for (const id of ids) {
        const held = this.sizeOf.get(key, id) as Row | undefined

        if (!held) continue

        this.drop.run(key, id)
        freed += num(held, 'size')
        gone.push(id)
      }

      if (freed > 0) this.grow.run(-freed, key)
    })

    // Файлы - после базы: сбой посреди удаления оставит лишний файл, а не строку без файла.
    const dir = join(this.root, accountDirOf(key))

    for (const id of gone) rmSync(join(dir, id), { force: true })

    return gone.length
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

  /** Потолок частей. Часть, которая не растит аккаунт, проходит и у полного. */
  private checkRoom(bytes: number, grown: number) {
    const max = this.limits.maxAccountPartBytes

    if (grown > 0 && bytes + grown > max) {
      throw new Refusal(
        'account-full',
        `The account holds ${bytes} of ${max} bytes of files; this part adds ${grown} more.`,
      )
    }
  }
}
