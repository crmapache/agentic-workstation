import { rename, readFile } from 'node:fs/promises'

import type { AchievementState } from '@shared/claude-stats'

import { JsonFile } from '../../storage/json-file'
import { metricsOf } from './achievement-metrics'
import { RULES_VERSION, forgottenSince, evaluateAchievements } from './achievement-rules'
import type { DayRecord } from './day-record'
import type { StatsBook } from './stats-book'
import { emptyBook, decodeBook, encodeBook, daysTogether } from './stats-book'
import { localDay } from './stats-dates'
import { STATS_SAVE_MS, STATS_EVALUATE_MS } from './stats.constants'

/** Что книге нужно снаружи: куда сообщать об изменении и откуда брать «сейчас». */
export type LedgerHost = {
  onChange: () => void
  now?: () => number
}

/**
 * Книга статистики машины: дни всех проектов и моменты тиров ачивок, в памяти и в
 * `statistics.json` в userData. Изменения идут через update; на диск - не сразу, а раз в
 * STATS_SAVE_MS (тикер метит минуту дважды в минуту), остаток - при выходе (flush).
 * Ачивки переоцениваются вскоре после изменения, и момент нового тира записывается здесь, а
 * не в окне: тир, взятый без открытой вкладки, тоже должен получить свою дату.
 */
export class StatsLedger {
  private folded: Map<string, DayRecord> | null = null
  private dirty = false
  private saveTimer: NodeJS.Timeout | null = null
  private evaluateTimer: NodeJS.Timeout | null = null
  private readonly file: JsonFile<Record<string, unknown>>
  private readonly now: () => number

  private constructor(
    private book: StatsBook,
    path: string,
    private readonly host: LedgerHost,
  ) {
    this.file = new JsonFile(path)
    this.now = host.now ?? Date.now
  }

  /**
   * Книга с диска. Файла нет - новая; файл не разбирается (оборванная запись) - кладётся в
   * сторону, а не затирается: вдруг кому-то он ещё нужен руками.
   */
  static async load(path: string, host: LedgerHost): Promise<StatsLedger> {
    const text = await readFile(path, 'utf8').catch(() => null)
    let book = emptyBook()

    if (text !== null) {
      const parsed = parseJson(text)
      const decoded = parsed === undefined ? null : decodeBook(parsed)

      if (decoded) book = decoded
      else {
        console.warn('[stats] книга статистики не читается - начинаю новую, старую кладу рядом')
        await rename(path, `${path}.broken-${Date.now()}`).catch(() => undefined)
      }
    }

    const ledger = new StatsLedger(book, path, host)

    ledger.start()

    return ledger
  }

  /** Прочитать книгу. Отданное не хранить: оно меняется. */
  read<T>(read: (book: StatsBook) => T): T {
    return read(this.book)
  }

  /** Поменять книгу: запись на диск и переоценка ачивок - чуть позже, вместе с соседними. */
  update<T>(change: (book: StatsBook) => T): T {
    const result = change(this.book)

    this.dirty = true
    this.folded = null
    this.scheduleSave()
    this.scheduleEvaluation()
    this.host.onChange()

    return result
  }

  /** Дни машины (все проекты, свёрнутые по дате) - до следующего изменения книги. */
  days(): Map<string, DayRecord> {
    this.folded ??= daysTogether(this.book)

    return this.folded
  }

  /**
   * Где стоит каждая ачивка, с моментами тиров. Новые тиры записываются сейчас: момент
   * пересечения планки должен остаться, открыта вкладка или нет.
   */
  achievements(today = localDay(this.now())): AchievementState[] {
    const floors = new Map(
      [...this.book.earned].map(([id, tiers]) => [id, Math.max(0, ...tiers.keys())]),
    )
    const states = evaluateAchievements(metricsOf(this.book, this.days(), today), floors)
    const at = this.now()
    let changed = false

    for (const state of states) {
      const tiers = this.book.earned.get(state.id) ?? new Map<number, number>()

      for (let tier = 1; tier <= state.tier; tier += 1) {
        if (tiers.has(tier)) continue

        tiers.set(tier, at)
        changed = true
      }

      if (tiers.size > 0) this.book.earned.set(state.id, tiers)
    }

    if (changed) {
      this.dirty = true
      this.scheduleSave()
    }

    return states.map((state) => ({
      ...state,
      earned: Object.fromEntries(this.book.earned.get(state.id) ?? []),
    }))
  }

  /** Записать то, что ждёт, сейчас: выход из IDE. */
  async flush(): Promise<void> {
    if (this.evaluateTimer) {
      clearTimeout(this.evaluateTimer)
      this.evaluateTimer = null
      this.achievements()
    }

    await this.save()
  }

  /** Начало счёта и забывание тиров, чьи планки сдвинулись с прошлого замера. */
  private start() {
    if (this.book.since === 0) {
      this.book.since = this.now()
      this.dirty = true
    }

    if (this.book.rulesVersion < RULES_VERSION) {
      for (const id of forgottenSince(this.book.rulesVersion)) this.book.earned.delete(id)

      this.book.rulesVersion = RULES_VERSION
      this.dirty = true
    }

    if (this.dirty) this.scheduleSave()
  }

  private scheduleSave() {
    if (this.saveTimer) return

    this.saveTimer = setTimeout(() => void this.save(), STATS_SAVE_MS)
    this.saveTimer.unref()
  }

  private scheduleEvaluation() {
    if (this.evaluateTimer) return

    this.evaluateTimer = setTimeout(() => {
      this.evaluateTimer = null
      this.achievements()
    }, STATS_EVALUATE_MS)
    this.evaluateTimer.unref()
  }

  private async save() {
    if (this.saveTimer) clearTimeout(this.saveTimer)

    this.saveTimer = null

    if (!this.dirty) return

    // Снято до записи: то, что поменяется, пока файл пишется, попросит свою запись.
    this.dirty = false

    await this.file.write(encodeBook(this.book)).catch((error: unknown) => {
      // Вид сбоя, а не текст: текст ошибки файла - это путь, а в пути имя человека.
      console.warn('[stats] книга не записалась:', (error as Error).name)
      this.dirty = true
      this.scheduleSave()
    })
  }
}

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}
