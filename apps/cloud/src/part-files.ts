import { createHash } from 'node:crypto'
import { rmSync, mkdirSync, existsSync, renameSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'

/**
 * Папка частей в папке данных. Снимок базы (backup.ts) её не берёт: байты в ней уже шифр, а их копия -
 * в бакете (mirror.ts).
 */
export const PARTS_DIR = 'parts'

/**
 * Папка частей аккаунта - 32 знака hex от sha256 ключа: ключ аккаунта в пути не лежит (имена
 * папок видны в листинге и в бэкапе), а base64url ключа на диске без учёта регистра (том на
 * macOS в разработке) склеил бы два аккаунта в одну папку.
 */
export const accountDirOf = (key: string): string =>
  createHash('sha256').update(key).digest('hex').slice(0, 32)

/** Имя части в бакете: то же, что на диске. */
export const pathOf = (account: string, id: string): string =>
  `${PARTS_DIR}/${accountDirOf(account)}/${id}`

const isMissing = (error: unknown): boolean =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT'

/** Файлы частей на диске сервера. */
export class PartFiles {
  private readonly dataDir: string

  constructor(dataDir: string) {
    this.dataDir = dataDir
  }

  /**
   * Положить часть рядом, в ту же папку, и переименовать: rename там атомарен, читатель видит
   * прежнюю часть или новую целиком. Точка в начале временного имени - имя не по форме id, за часть
   * его не примут. commit зовётся между записью и переименованием: не вышел - прежняя часть цела.
   */
  write(account: string, id: string, bytes: Buffer, commit: () => void): void {
    const file = this.fileOf(account, id)
    const temp = join(dirname(file), `.${id}.tmp`)

    try {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(temp, bytes)
      commit()
      renameSync(temp, file)
    } catch (error) {
      rmSync(temp, { force: true })

      throw error
    }
  }

  read(account: string, id: string): Buffer | null {
    try {
      return readFileSync(this.fileOf(account, id))
    } catch (error) {
      if (isMissing(error)) return null

      throw error
    }
  }

  has(account: string, id: string): boolean {
    return existsSync(this.fileOf(account, id))
  }

  remove(account: string, id: string): void {
    rmSync(this.fileOf(account, id), { force: true })
  }

  /** Все части аккаунта разом. */
  removeAll(account: string): void {
    rmSync(join(this.dataDir, PARTS_DIR, accountDirOf(account)), { recursive: true, force: true })
  }

  private fileOf(account: string, id: string): string {
    return join(this.dataDir, pathOf(account, id))
  }
}
