import { randomUUID } from 'node:crypto'
import { rm, stat, mkdir, rename, readdir, copyFile, writeFile } from 'node:fs/promises'
import { join, basename } from 'node:path'

import { extensionOf } from '@shared/file-extension'
import { PREVIEW_IMAGE_TYPES } from '@shared/preview-images'

import { MAX_FILE_BYTES } from '@agentic-workstation/cloud-protocol/api'

/** Положенный файл: копия уже здесь, в книге его ещё нет. */
export type StagedFile = { id: string; name: string; size: number; type: string }

/** Потолок имени файла на дисках обеих систем. */
const MAX_NAME = 255

/** Типы не-картинок, которые стоит знать по имени: остальное - просто файл. */
const OTHER_TYPES: ReadonlyMap<string, string> = new Map([
  ['pdf', 'application/pdf'],
  ['txt', 'text/plain'],
  ['md', 'text/markdown'],
  ['log', 'text/plain'],
  ['csv', 'text/csv'],
  ['json', 'application/json'],
  ['mp4', 'video/mp4'],
  ['mov', 'video/quicktime'],
  ['webm', 'video/webm'],
  ['mp3', 'audio/mpeg'],
  ['m4a', 'audio/mp4'],
  ['ogg', 'audio/ogg'],
  ['wav', 'audio/wav'],
  ['zip', 'application/zip'],
])

/** Тип файла по имени: по нему окно решает, рисовать ли картинку. */
export const fileTypeOf = (name: string): string => {
  const extension = extensionOf(name)

  return (
    PREVIEW_IMAGE_TYPES.get(extension) ?? OTHER_TYPES.get(extension) ?? 'application/octet-stream'
  )
}

/** Имена устройств Windows: файл с таким именем (и с любым расширением) там не создать. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i

/**
 * Имя файла на диске и в записи: без пути и служебных знаков, не длиннее потолка, с расширением.
 * Его видит модель (путь для чтения) и человек (подпись), а на другой машине по нему же файл
 * ляжет в папку - поэтому правило одно для всех систем: уходят разделители путей, управляющие
 * знаки и то, чего не пускает Windows (`<>:"|?*`, точки и пробелы в конце, имена устройств).
 */
export const safeFileName = (name: string): string => {
  const clean = basename(name.replace(/\\/g, '/'))
    // eslint-disable-next-line no-control-regex -- управляющие знаки и есть то, что убираем
    .replace(/[\u0000-\u001f\u007f/:<>"|?*]/g, '_')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .trim()
  const named = clean || 'file'
  const safe = RESERVED.test(named) ? `_${named}` : named

  if (safe.length <= MAX_NAME) return safe

  const extension = extensionOf(safe)
  const tail = extension ? `.${extension}` : ''

  return `${safe.slice(0, MAX_NAME - tail.length)}${tail}`
}

/** Файл больше потолка или не файл: окну и модели - кодом badFile. */
export class FileRefused extends Error {}

/** Сколько живёт положенный, но так и не приложенный файл: окно закрыли, IDE упала. */
const STAGED_KEEP_MS = 24 * 60 * 60 * 1000

/**
 * Папка файлов книги на этом компьютере (ADR 0236, 0278): `<папка>/<id>/<имя>` - файлы
 * комментариев трекера и содержание артефактов, у каждой книги своя папка. Своё имя у файла
 * остаётся: модель читает его по пути, а программа, которой его откроют, узнаёт по расширению.
 * Файл сначала кладут сюда (staging - окно выбрало или вставило, модель назвала путь), а правка
 * комментария потом ссылается на его id: правка доски синхронна, а копия мегабайт - нет. Скачанный
 * из облака файл ложится сюда же целиком через временное имя - половины файла здесь не бывает.
 */
export class FileStore {
  private readonly staging = new Map<string, StagedFile>()
  /** Файлы, чьи байты лежат здесь целиком: вид комментариев спрашивает это синхронно. */
  private readonly present = new Set<string>()

  constructor(private readonly root: string) {}

  /** Узнать, какие файлы уже лежат здесь (старт IDE); временные имена недописанных не в счёт. */
  async scan() {
    const ids = await readdir(this.root).catch(() => [] as string[])

    for (const id of ids) {
      const names = await readdir(join(this.root, id)).catch(() => [] as string[])

      if (names.some((name) => !name.endsWith('.part'))) this.present.add(id)
    }
  }

  pathOf(id: string, name: string): string {
    return join(this.root, id, safeFileName(name))
  }

  /** Лежат ли байты файла здесь. */
  has(id: string): boolean {
    return this.present.has(id)
  }

  /** Положить копию файла с диска; отказ - не файл или больше потолка. */
  async stageFrom(path: string): Promise<StagedFile> {
    const info = await stat(path).catch(() => null)

    if (!info?.isFile() || info.size > MAX_FILE_BYTES) throw new FileRefused(path)

    const named = this.newFile(basename(path), info.size)
    const copy = this.pathOf(named.id, named.name)

    await mkdir(join(this.root, named.id), { recursive: true })
    await copyFile(path, copy)

    // Размер - копии, а не исходника: файл мог дописываться (лог dev-сервера), и в записи должен
    // быть размер тех байтов, что лежат здесь и уйдут в облако.
    const size = (await stat(copy)).size

    if (size > MAX_FILE_BYTES) {
      await this.remove(named.id)
      throw new FileRefused(path)
    }

    const file = { ...named, size }

    this.present.add(file.id)
    this.staging.set(file.id, file)

    return file
  }

  /** Положить байты без файла (вставка из буфера): имя даёт окно. */
  async stageBytes(name: string, bytes: Buffer): Promise<StagedFile> {
    if (bytes.length === 0 || bytes.length > MAX_FILE_BYTES) throw new FileRefused(name)

    const file = this.newFile(name, bytes.length)

    await this.write(file.id, file.name, bytes)
    this.staging.set(file.id, file)

    return file
  }

  /** Положенный файл для правки - один раз: приложенный второй раз в другой комментарий не идёт. */
  take(id: string): StagedFile | null {
    const file = this.staging.get(id) ?? null

    this.staging.delete(id)

    return file
  }

  /** Вернуть взятый файл: правка комментария отказала, и окно может попробовать снова. */
  giveBack(file: StagedFile) {
    this.staging.set(file.id, file)
  }

  /**
   * Убрать положенные, но не приложенные файлы: крестик на плашке в окне, закрытое поле, отказ
   * инструмента модели. Приложенный (уже взятый правкой) этим не убрать - его нет в staging.
   */
  async discard(ids: readonly string[]) {
    for (const id of ids) {
      if (!this.staging.delete(id)) continue

      await this.remove(id)
    }
  }

  /** Записать байты файла целиком: через временное имя, чтобы половины файла не было видно. */
  async write(id: string, name: string, bytes: Buffer) {
    const target = this.pathOf(id, name)
    const temp = join(this.root, id, `.${randomUUID()}.part`)

    await mkdir(join(this.root, id), { recursive: true })
    await writeFile(temp, bytes, { mode: 0o600 })
    await rename(temp, target).catch(async (error: unknown) => {
      await rm(temp, { force: true })
      throw error
    })
    this.present.add(id)
  }

  /** Убрать файл с этого компьютера. */
  async remove(id: string) {
    this.present.delete(id)
    await rm(join(this.root, id), { recursive: true, force: true })
  }

  /**
   * Убрать папки файлов, о которых книга не знает и которые не ждут правки: положили, но не
   * приложили (окно закрыли, IDE упала), - старше суток. known - id файлов в записях книги.
   */
  async sweep(known: ReadonlySet<string>, now: number) {
    const names = await readdir(this.root).catch(() => [] as string[])

    for (const name of names) {
      if (known.has(name) || this.staging.has(name)) continue

      const info = await stat(join(this.root, name)).catch(() => null)

      if (info && now - info.mtimeMs > STAGED_KEEP_MS) await this.remove(name)
    }
  }

  private newFile(name: string, size: number): StagedFile {
    const safe = safeFileName(name)

    return { id: randomUUID(), name: safe, size, type: fileTypeOf(safe) }
  }
}
