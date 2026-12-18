import { open } from 'node:fs/promises'

import type { TrackerFileProblem } from '@shared/tracker-comments'
import { TRACKER_FILE_KEEP_DAYS } from '@shared/tracker-comments'

import { CloudFault } from '../cloud/cloud-client'
import type { CloudFiles } from '../cloud/cloud-parts'
import type { TrackerBook } from './tracker-book'
import {
  sizeOf,
  readPart,
  deletedAt,
  partIdsOf,
  uploadedTo,
  partCountOf,
} from './tracker-file-parts'
import type { TrackerFileStore } from './tracker-files'
import type { TrackerRecord } from './tracker-records'
import { flagOf, textOf, isAlive } from './tracker-records'

const DAY_MS = 24 * 60 * 60 * 1000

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
  problem: (fileId: string) => TrackerFileProblem | null
}

/**
 * Файлы комментариев между этим компьютером и облаком (ADR 0236). Своё приложенное уходит в
 * облако частями - по одной, с отметкой каждой принятой (`TrackerBook.upload`), так что оборванная
 * отправка продолжается со следующей части; целиком принятый файл отмечается в записи аккаунтом
 * (`uploadedTo`): по нему другой компьютер того же аккаунта знает, что файл можно качать, а смена
 * аккаунта или облако из бэкапа отправляют файлы снова. Чужой файл качается, только когда его
 * открывают, - лог может держать гигабайт скриншотов. Удалённый файл через TRACKER_FILE_KEEP_DAYS
 * уходит из облака и с диска, а запись получает `purged`: до того его возвращает «Undo».
 */
export class TrackerFileSync {
  private cloud: () => CloudFiles | null = () => null
  private uploading: Promise<void> | null = null
  private again = false
  private retry: ReturnType<typeof setTimeout> | null = null
  private readonly downloads = new Map<string, Promise<boolean>>()
  private readonly problems = new Map<string, { code: TrackerFileProblem; until: number }>()

  constructor(
    private readonly book: TrackerBook,
    private readonly store: TrackerFileStore,
    /** Байты файла появились здесь или поменялась беда файла: вид комментариев перерисовывается. */
    private readonly onChange: () => void,
    /**
     * Книга сверена с облаком: до того отправка не идёт - отметка `uploadedTo`, поставленная по
     * устаревшей копии, вернула бы карточку, удалённую на другом компьютере (healOrphans).
     */
    private readonly ready: () => boolean = () => true,
    private readonly now: () => number = Date.now,
  ) {}

  /** Облако подключилось (или выключилось): отправка берёт части через него. */
  connect(cloud: () => CloudFiles | null) {
    this.cloud = cloud
    void this.kick()
  }

  /** Что о файлах знает эта машина - для вида комментариев. */
  facts(): FileFacts {
    return {
      present: (id) => this.store.has(id),
      account: this.book.account,
      problem: (id) => this.problemOf(id),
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
        console.warn('[tracker] файлы не ушли в облако, попробую позже:', error)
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
   * Убрать удалённые файлы, пролежавшие срок: из облака, с диска, отметкой в записи. Только по
   * сверенной копии: старая копия не знает, что файл вернули на другом компьютере. Части уходят и у
   * файла, который не дошёл целиком (обрыв, полный аккаунт): сервер на отсутствующую часть не
   * ругается. Без облака ждут все, чьи части могли куда-то уйти.
   */
  async purge() {
    const due = this.book
      .records()
      .filter((record) => record.kind === 'file' && !flagOf(record, 'purged'))
      .filter((record) => {
        const at = deletedAt(record)

        return at !== null && this.now() - at >= TRACKER_FILE_KEEP_DAYS * DAY_MS
      })
    const cloud = this.cloud()
    const done = cloud
      ? due
      : due.filter((record) => !uploadedTo(record) && !this.book.upload(record.id))

    if (done.length === 0) return

    if (cloud) await cloud.remove(done.flatMap((record) => partIdsOf(record.id, sizeOf(record))))

    for (const record of done) {
      await this.store.remove(record.id)
      this.book.setUpload(record.id, null)
      this.book.write(record.id, { purged: true }, true)
    }

    this.book.commit()
  }

  /** Убрать с диска то, о чём книга не знает: положили, но не приложили. */
  sweep() {
    const known = new Set(
      this.book
        .records()
        .filter((record) => record.kind === 'file' && !flagOf(record, 'purged'))
        .map((record) => record.id),
    )

    return this.store.sweep(known, this.now())
  }

  stop() {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
  }

  private problemOf(fileId: string): TrackerFileProblem | null {
    const problem = this.problems.get(fileId)

    return problem && problem.until > this.now() ? problem.code : null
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
  private waiting(account: string): TrackerRecord[] {
    return this.book.records().filter((record) => {
      if (record.kind !== 'file' || !isAlive(record) || !this.store.has(record.id)) return false

      const link = this.book.upload(record.id)
      const sent = link?.account === account ? link.sent : 0

      return uploadedTo(record) !== account || sent < partCountOf(sizeOf(record))
    })
  }

  /**
   * Отправка по файлу: беда одного файла (место аккаунта, файл не читается) откладывает только
   * его, остальные идут; сбой сети или облака останавливает заход - его повторит следующий.
   */
  private async uploadAll() {
    const cloud = this.cloud()
    const account = this.book.account

    if (!cloud || !account || !this.ready()) return

    for (const record of this.waiting(account)) {
      if (this.problemOf(record.id)) continue

      try {
        await this.upload(cloud, record, account)
        this.book.write(record.id, { uploadedTo: account })
        this.setProblem(record.id, null)
      } catch (error) {
        if (error instanceof CloudFault && error.failure !== 'accountFull') throw error

        this.setProblem(record.id, error instanceof CloudFault ? 'accountFull' : 'unreadable')
        console.warn('[tracker] файл комментария не ушёл в облако:', record.id, error)
      }
    }
  }

  private setProblem(fileId: string, code: TrackerFileProblem | null) {
    const was = this.problemOf(fileId)

    if (code) this.problems.set(fileId, { code, until: this.now() + PROBLEM_PAUSE_MS })
    else this.problems.delete(fileId)

    if (was !== code) this.onChange()
  }

  /** Файл частями с той, на которой остановились в этом аккаунте; каждая принятая - отметка. */
  private async upload(cloud: CloudFiles, record: TrackerRecord, account: string) {
    const size = sizeOf(record)
    const link = this.book.upload(record.id)
    const parts = partIdsOf(record.id, size)
    const handle = await open(this.store.pathOf(record.id, textOf(record, 'name')), 'r')

    try {
      for (
        let index = link?.account === account ? link.sent : 0;
        index < parts.length;
        index += 1
      ) {
        await cloud.put(parts[index] ?? '', await readPart(handle, size, index))
        this.book.setUpload(record.id, { account, sent: index + 1 })
      }
    } finally {
      await handle.close()
    }
  }

  private async download(fileId: string): Promise<boolean> {
    const record = this.book.get(fileId)
    const cloud = this.cloud()
    const account = this.book.account

    if (!record || record.kind !== 'file' || !cloud || !account) return false
    if (uploadedTo(record) !== account) return false

    try {
      const parts: Buffer[] = []

      for (const partId of partIdsOf(fileId, sizeOf(record))) {
        const part = await cloud.get(partId)

        if (!part) return false

        parts.push(part)
      }

      const bytes = Buffer.concat(parts)

      // Части не того размера - облако отдало не то: такой файл не кладём.
      if (bytes.length !== sizeOf(record)) return false

      await this.store.write(fileId, textOf(record, 'name'), bytes)
      this.onChange()

      return true
    } catch (error) {
      console.warn('[tracker] файл не скачался:', error)

      return false
    }
  }
}
