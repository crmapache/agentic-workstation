import { open } from 'node:fs/promises'

import type { PartPool } from '@agentic-workstation/cloud-protocol/api'

import { CloudFault } from './cloud-client'
import type { CloudFiles } from './cloud-parts'
import { readPart, partIdsOf, partCountOf } from './file-parts'
import type { FileStore } from './file-store'

/**
 * Отправка файла в облако с этого компьютера: в какой аккаунт и сколько частей уже принято.
 * Оборванная отправка продолжается со следующей части; другой аккаунт - заново.
 */
export type UploadLink = { account: string; sent: number }

/** Почему файл не ушёл: место аккаунта кончилось или его здесь не прочитать. */
export type FileProblem = 'accountFull' | 'unreadable'

/** После сбоя облака отправка ждёт столько и пробует снова (и раньше - на любую перемену). */
const RETRY_MS = 60_000

/**
 * Файл, который не ушёл по своей причине (место аккаунта кончилось, файл здесь не читается),
 * столько не пробуется снова - иначе каждый заход синхронизации гнал бы его части по кругу.
 */
const PROBLEM_PAUSE_MS = 60 * 60 * 1000

/** Что знает о файлах эта машина, кроме записей: где байты, в какой аккаунт ушли, что мешает. */
export type FileFacts = {
  present: (fileId: string) => boolean
  /** Аккаунт облака, с которым сверена книга; null - облака ещё не было. */
  account: string | null
  problem: (fileId: string) => FileProblem | null
  /** Файл в облако и не собирается: запись оставлена только здесь. */
  stays: (fileId: string) => boolean
}

/** Файл книги глазами отправки: что о нём говорит запись. */
export type BookFile = {
  id: string
  name: string
  size: number
  /** Аккаунт, где файл лежит целиком; '' - ещё нигде. */
  uploadedTo: string
  /** Когда удалили; null - живой. */
  deletedAt: number | null
  /** Байты удалённого уже убраны. */
  purged: boolean
  /** Человек оставил запись только на этом компьютере (ADR 0276): её файлы в облако не уходят. */
  isLocal: boolean
}

/**
 * Книга, чьи файлы ездят в облако: файлы комментариев трекера, содержание и картинки артефактов. Вид
 * записи и её поля знает книга, отправка - только это.
 */
export type FileShelf = {
  readonly account: string | null
  files: () => BookFile[]
  /** Оставлена ли запись файла только на этом компьютере. */
  locality: () => (id: string) => boolean
  file: (id: string) => BookFile | null
  /** Сколько частей и в какой аккаунт уже ушло отсюда. */
  upload: (id: string) => UploadLink | null
  setUpload: (id: string, link: UploadLink | null) => void
  markUploaded: (id: string, account: string) => void
  /** Удалённые убраны отовсюду: отметить разом, одной перерисовкой. */
  markPurged: (ids: readonly string[]) => void
}

export type FileSyncOptions = {
  shelf: FileShelf
  store: FileStore
  /** Байты файла появились здесь или поменялась беда файла: вид перерисовывается. */
  onChange: () => void
  /**
   * Книга сверена с облаком: до того отправка не идёт - отметка `uploadedTo`, поставленная по
   * устаревшей копии, вернула бы запись, удалённую на другом компьютере.
   */
  ready?: () => boolean
  now?: () => number
  /** Сколько удалённый файл ещё лежит, пока его можно вернуть. */
  keepMs: number
  /** Чьё место занимают части (ADR 0276). */
  pool?: PartPool
  /** Кем подписать строки журнала. */
  label: string
}

/**
 * Файлы книги между этим компьютером и облаком (ADR 0236, 0278). Своё уходит в облако частями - по
 * одной, с отметкой каждой принятой (`FileShelf.upload`), так что оборванная
 * отправка продолжается со следующей части; целиком принятый файл отмечается в записи аккаунтом
 * (`uploadedTo`): по нему другой компьютер того же аккаунта знает, что файл можно качать, а смена
 * аккаунта или облако из бэкапа отправляют файлы снова. Чужой файл качается, только когда его
 * открывают, - лог может держать гигабайт скриншотов. Удалённый файл через keepMs
 * уходит из облака и с диска, а запись получает `purged`: до того его возвращает «Undo».
 */
export class CloudFileSync {
  private cloud: () => CloudFiles | null = () => null
  private uploading: Promise<void> | null = null
  private again = false
  /** Файл, чьи части уходят прямо сейчас, и когда отправка его отпустит. */
  private sending: { id: string; done: Promise<void> } | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private readonly downloads = new Map<string, Promise<boolean>>()
  private readonly problems = new Map<string, { code: FileProblem; until: number }>()

  private readonly shelf: FileShelf
  private readonly store: FileStore

  constructor(private readonly options: FileSyncOptions) {
    this.shelf = options.shelf
    this.store = options.store
  }

  /** Облако подключилось (или выключилось): отправка берёт части через него. */
  connect(cloud: () => CloudFiles | null) {
    this.cloud = cloud
    void this.kick()
  }

  /** Что о файлах знает эта машина - для вида комментариев. */
  facts(): FileFacts {
    return {
      present: (id) => this.store.has(id),
      account: this.shelf.account,
      problem: (id) => this.problemOf(id),
      stays: this.shelf.locality(),
    }
  }

  /** Отправить в облако всё своё, что ещё не там; заход - один за раз, лишние сливаются. */
  kick(): Promise<void> {
    if (this.uploading) {
      this.again = true

      return this.uploading
    }

    this.uploading = this.uploadAll()
      .catch((error: unknown) => {
        console.warn(`[${this.options.label}] файлы не ушли в облако, попробую позже:`, error)
        this.later()
      })
      .finally(() => {
        this.uploading = null

        if (this.again) {
          this.again = false
          void this.kick()
        }
      })

    return this.uploading
  }

  /** Байты файла здесь - скачать из облака, если их нет; false - пока не достать. */
  ensureLocal(fileId: string): Promise<boolean> {
    if (this.store.has(fileId)) return Promise.resolve(true)

    let download = this.downloads.get(fileId)

    if (!download) {
      download = this.download(fileId).finally(() => this.downloads.delete(fileId))
      this.downloads.set(fileId, download)
    }

    return download
  }

  /**
   * Скачать всё, чего здесь нет, - перед сменой аккаунта: ключ нового старые части не откроет.
   * Файл, который другой компьютер ещё не догрузил, взять неоткуда. Возвращает, сколько не вышло.
   */
  async gather(): Promise<number> {
    let missing = 0

    for (const file of this.shelf.files()) {
      if (file.deletedAt !== null || this.store.has(file.id)) continue
      if (!(await this.ensureLocal(file.id))) missing += 1
    }

    return missing
  }

  /**
   * Убрать удалённые файлы, пролежавшие срок: из облака, с диска, отметкой в записи. Только по
   * сверенной копии: старая копия не знает, что файл вернули на другом компьютере. Части уходят и у
   * файла, который не дошёл целиком (обрыв, полный аккаунт): сервер на отсутствующую часть не
   * ругается. Без облака ждут все, чьи части могли куда-то уйти.
   */
  async purge() {
    const due = this.shelf
      .files()
      .filter((file) => !file.purged && file.deletedAt !== null)
      .filter((file) => this.time() - (file.deletedAt ?? 0) >= this.options.keepMs)
    const cloud = this.cloud()
    const done = cloud ? due : due.filter((file) => !file.uploadedTo && !this.shelf.upload(file.id))

    if (done.length === 0) return
    // Файл ещё уезжает: часть, отправленная раньше уборки, легла бы в облако после неё.
    if (done.some((file) => file.id === this.sending?.id)) await this.sending?.done

    if (cloud) await cloud.remove(done.flatMap((file) => partIdsOf(file.id, file.size)))

    for (const { id } of done) {
      await this.store.remove(id)
      this.shelf.setUpload(id, null)
    }

    this.shelf.markPurged(done.map((file) => file.id))
  }

  /** Убрать с диска то, о чём книга не знает: положили, но не приложили. */
  sweep() {
    const known = new Set(
      this.shelf
        .files()
        .filter((file) => !file.purged)
        .map((file) => file.id),
    )

    return this.store.sweep(known, this.time())
  }

  stop() {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
  }

  private problemOf(fileId: string): FileProblem | null {
    const problem = this.problems.get(fileId)

    return problem && problem.until > this.time() ? problem.code : null
  }

  private later() {
    if (this.retry) return

    this.retry = setTimeout(() => {
      this.retry = null
      void this.kick()
    }, RETRY_MS)
    this.retry.unref()
  }

  /** Своё, что ещё не лежит целиком в этом аккаунте облака. */
  private waiting(account: string): BookFile[] {
    return this.shelf.files().filter((file) => {
      if (file.deletedAt !== null || file.isLocal || !this.store.has(file.id)) return false

      const link = this.shelf.upload(file.id)
      const sent = link?.account === account ? link.sent : 0

      return file.uploadedTo !== account || sent < partCountOf(file.size)
    })
  }

  /**
   * Отправка по файлу: беда одного файла (место аккаунта, файл не читается) откладывает только
   * его, остальные идут; сбой сети или облака останавливает заход - его повторит следующий.
   */
  private async uploadAll() {
    const cloud = this.cloud()
    const account = this.shelf.account

    if (!cloud || !account || !this.isReady()) return

    for (const file of this.waiting(account)) {
      if (this.problemOf(file.id)) continue

      const work = this.upload(cloud, file, account)

      this.sending = {
        id: file.id,
        done: work.then(
          () => undefined,
          () => undefined,
        ),
      }

      try {
        if (await work) this.shelf.markUploaded(file.id, account)
        this.setProblem(file.id, null)
      } catch (error) {
        if (error instanceof CloudFault && error.failure !== 'accountFull') throw error

        this.setProblem(file.id, error instanceof CloudFault ? 'accountFull' : 'unreadable')
        console.warn(`[${this.options.label}] файл не ушёл в облако:`, file.id, error)
      } finally {
        this.sending = null
      }
    }
  }

  /** Файл всё ещё нужен: пока он уезжал, его могли удалить. */
  private isWanted(id: string): boolean {
    return this.shelf.file(id)?.deletedAt === null
  }

  private setProblem(fileId: string, code: FileProblem | null) {
    const was = this.problemOf(fileId)

    if (code) this.problems.set(fileId, { code, until: this.time() + PROBLEM_PAUSE_MS })
    else this.problems.delete(fileId)

    if (was !== code) this.options.onChange()
  }

  /**
   * Файл частями с той, на которой остановились в этом аккаунте; каждая принятая - отметка. false - файл
   * удалили по ходу: дальше он не едет, а отправленное заберёт уборка.
   */
  private async upload(cloud: CloudFiles, file: BookFile, account: string): Promise<boolean> {
    const link = this.shelf.upload(file.id)
    const parts = partIdsOf(file.id, file.size)
    const done = link?.account === account ? link.sent : 0
    // Место - под весь файл сразу; облако помнит меньше частей, чем мы, - продолжаем с его числа.
    const held = await cloud.reserve(file.id, file.size)
    const handle = await open(this.store.pathOf(file.id, file.name), 'r')

    try {
      for (let index = Math.min(done, held); index < parts.length; index += 1) {
        if (!this.isWanted(file.id)) return false
        const bytes = await readPart(handle, file.size, index)

        await cloud.put(parts[index] ?? '', bytes, this.options.pool)
        this.shelf.setUpload(file.id, { account, sent: index + 1 })
      }
    } finally {
      await handle.close()
    }

    return this.isWanted(file.id)
  }

  private async download(fileId: string): Promise<boolean> {
    const file = this.shelf.file(fileId)
    const cloud = this.cloud()
    const account = this.shelf.account

    if (!file || !cloud || !account || file.uploadedTo !== account) return false

    try {
      const parts: Buffer[] = []

      for (const partId of partIdsOf(fileId, file.size)) {
        const part = await cloud.get(partId)

        if (!part) return false

        parts.push(part)
      }

      const bytes = Buffer.concat(parts)

      // Части не того размера - облако отдало не то: такой файл не кладём.
      if (bytes.length !== file.size) return false

      await this.store.write(fileId, file.name, bytes)
      this.options.onChange()

      return true
    } catch (error) {
      console.warn(`[${this.options.label}] файл не скачался:`, error)

      return false
    }
  }

  private time() {
    return (this.options.now ?? Date.now)()
  }

  private isReady() {
    return (this.options.ready ?? (() => true))()
  }
}
