import type { DatabaseSync, StatementSync } from 'node:sqlite'

import type { Bucket } from './bucket.ts'
import type { Row } from './db.ts'
import { num } from './db.ts'
import type { PartFiles } from './part-files.ts'
import { pathOf } from './part-files.ts'

/** Сколько частей за один заход: дольше - остановка сервера ждала бы конца длинного списка. */
const BATCH = 50
/** Пауза между заходами, когда копировать нечего, и после сбоя бакета. */
const IDLE_MS = 15_000

export type MirrorOptions = {
  /** Сколько дней часть лежит ещё и на диске сервера; 0 - всегда. */
  localDays: number
  log: (line: string) => void
  now?: () => number
}

/**
 * Копия частей в бакете (ADR 0277). Принимает часть всегда диск сервера: запись не ждёт бакета и не
 * падает вместе с ним. Копирует следом один работник: сначала убирает удалённое, потом кладёт новое -
 * по одной, поэтому удаление старой части никогда не обгонит запись новой под тем же именем. Часть,
 * заведённая до бакета, копируется тем же ходом. Скопированная и старая с диска уходит: дальше её
 * отдаёт бакет.
 */
export class Mirror {
  private readonly bucket: Bucket
  private readonly files: PartFiles
  private readonly options: MirrorOptions
  private readonly now: () => number
  private readonly trash: StatementSync
  private readonly forget: StatementSync
  private readonly waiting: StatementSync
  private readonly mark: StatementSync
  private readonly toTrash: StatementSync
  private readonly old: StatementSync
  private readonly evicted: StatementSync
  private timer: NodeJS.Timeout | null = null
  private running: Promise<void> | null = null
  private isStopped = false
  private wasFailing = false

  constructor(db: DatabaseSync, files: PartFiles, bucket: Bucket, options: MirrorOptions) {
    this.bucket = bucket
    this.files = files
    this.options = options
    this.now = options.now ?? Date.now
    this.trash = db.prepare('SELECT path FROM part_trash ORDER BY added_at LIMIT ?')
    this.forget = db.prepare('DELETE FROM part_trash WHERE path = ?')
    this.waiting = db.prepare(
      'SELECT account, id, created_at FROM parts WHERE remote = 0 ORDER BY created_at LIMIT ?',
    )
    this.mark = db.prepare(
      'UPDATE parts SET remote = 1 WHERE account = ? AND id = ? AND created_at = ?',
    )
    this.toTrash = db.prepare('INSERT OR IGNORE INTO part_trash (path, added_at) VALUES (?, ?)')
    this.old = db.prepare(
      'SELECT account, id FROM parts WHERE remote = 1 AND local = 1 AND created_at < ? LIMIT ?',
    )
    this.evicted = db.prepare('UPDATE parts SET local = 0 WHERE account = ? AND id = ?')
  }

  /** Есть что копировать или убирать: начать сейчас, а не ждать паузы. */
  kick(): void {
    if (this.isStopped || this.running) return
    if (this.timer) clearTimeout(this.timer)

    this.running = this.round()
      .then((isMore) => this.again(isMore ? 0 : IDLE_MS))
      .catch((error: unknown) => {
        // Бакет молчит - одна строка на всю поломку, а не каждые пятнадцать секунд.
        if (!this.wasFailing)
          this.options.log(
            `бакет не отвечает, части ждут на диске: ${error instanceof Error ? error.message : String(error)}`,
          )

        this.wasFailing = true
        this.again(IDLE_MS)
      })
      .finally(() => {
        this.running = null
      })
  }

  /** Остановиться после текущей части. */
  async stop(): Promise<void> {
    this.isStopped = true
    if (this.timer) clearTimeout(this.timer)
    await this.running
  }

  /** Один заход; true - осталось ещё. */
  async round(): Promise<boolean> {
    const gone = this.trash.all(BATCH) as Row[]

    for (const { path } of gone) {
      if (this.isStopped) return false

      await this.bucket.remove(String(path))
      this.forget.run(String(path))
    }

    const waiting = this.waiting.all(BATCH) as Row[]

    for (const row of waiting) {
      if (this.isStopped) return false

      await this.copy(String(row['account']), String(row['id']), num(row, 'created_at'))
    }

    if (this.wasFailing) this.options.log('бакет снова отвечает')

    this.wasFailing = false
    this.evict()

    return gone.length === BATCH || waiting.length === BATCH
  }

  private async copy(account: string, id: string, createdAt: number) {
    const bytes = this.files.read(account, id)

    // Строка есть, а файла нет (база и папка подняты из копий разного часа): копировать нечего.
    if (!bytes) {
      this.mark.run(account, id, createdAt)

      return
    }

    const path = pathOf(account, id)

    await this.bucket.put(path, bytes)

    // Пока часть шла, её удалили: в бакете она уже лишняя.
    if (this.mark.run(account, id, createdAt).changes === 0 && !this.files.has(account, id))
      this.toTrash.run(path, this.now())
  }

  /** Освободить диск: скопированное старше срока лежит только в бакете. */
  private evict() {
    if (this.options.localDays <= 0) return

    const before = this.now() - this.options.localDays * 24 * 60 * 60_000

    for (const row of this.old.all(before, BATCH) as Row[]) {
      this.files.remove(String(row['account']), String(row['id']))
      this.evicted.run(String(row['account']), String(row['id']))
    }
  }

  private again(ms: number) {
    if (this.isStopped) return

    this.timer = setTimeout(() => {
      this.timer = null
      this.kick()
    }, ms)
    this.timer.unref()
  }
}
