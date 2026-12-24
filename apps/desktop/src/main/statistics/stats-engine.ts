import type { DatabaseSync } from 'node:sqlite'

import { PROVIDER_IDS } from '@shared/providers'
import type { StatsFilter, StatsPeriod, StatsReport, StatsScanProgress } from '@shared/statistics'

import { answerCostOf, PRICES_VERSION } from './pricing'
import { readMeta, writeMeta, openStatsDb, inTransaction } from './stats-db'
import { forgetSession } from './stats-forget'
import { StatsStore } from './stats-store'
import type { ScanSource } from './journals/journal-format'
import type { ScanResult } from './journals/journal-scanner'
import { JournalScanner } from './journals/journal-scanner'
import type { LiveNote } from './live/live-notes'
import { LiveNotes } from './live/live-notes'
import { buildReport } from './queries/stats-report'

/**
 * Папка, где шла работа, её проект (null - ещё не решён) и служебная ли она: там спрашивает
 * модель сама IDE, а не человек.
 */
export type PlaceRow = { id: number; path: string; project: string | null; service: boolean }

export type PlaceProject = Omit<PlaceRow, 'path'>

/** Что умеет движок: запрос и ответ каждого действия. */
export type EngineOps = {
  scan: { request: { sources: ScanSource[] }; response: ScanResult }
  query: {
    request: { period: StatsPeriod; filter: StatsFilter; now: number }
    response: StatsReport
  }
  note: { request: { note: LiveNote }; response: null }
  places: { request: { onlyUnresolved: boolean }; response: PlaceRow[] }
  setProjects: { request: { rows: PlaceProject[] }; response: null }
  /** Разговор удалён насовсем (ADR 0155): его записи уходят из базы. */
  forget: { request: { provider: string; uuid: string }; response: null }
}

export type EngineOp = keyof EngineOps

export type EngineRequest<K extends EngineOp = EngineOp> = K extends EngineOp
  ? { op: K } & EngineOps[K]['request']
  : never

const FIRST_PASS_KEY = 'first_pass_at'
const LAST_SCAN_KEY = 'last_scan_at'
const PRICES_KEY = 'prices_version'

const metaNumber = (db: DatabaseSync, key: string): number | null => {
  const value = Number(readMeta(db, key))

  return Number.isFinite(value) && value > 0 ? value : null
}

/**
 * Вся работа с базой статистики. Живёт в своём потоке (scan-worker.ts), в тестах - прямо в
 * процессе: node:sqlite синхронный, и выборка за год или первый проход по гигабайтам
 * журналов в главном процессе останавливали бы окно.
 */
export class StatsEngine {
  private readonly db: DatabaseSync
  private readonly store: StatsStore
  private readonly scanner: JournalScanner
  private readonly notes: LiveNotes
  private scanning: Promise<ScanResult> | null = null
  private progress: StatsScanProgress

  constructor(
    dbPath: string,
    private readonly onProgress: (progress: StatsScanProgress) => void = () => undefined,
  ) {
    this.db = openStatsDb(dbPath)
    this.store = new StatsStore(this.db)
    this.scanner = new JournalScanner(this.store)
    this.notes = new LiveNotes(this.store)
    this.repriceIfNeeded()
    this.progress = {
      running: false,
      firstPassDone: metaNumber(this.db, FIRST_PASS_KEY) !== null,
      filesDone: 0,
      filesTotal: 0,
      bytesDone: 0,
      bytesTotal: 0,
      lastScanAt: metaNumber(this.db, LAST_SCAN_KEY),
    }
  }

  handle<K extends EngineOp>(request: EngineRequest<K>): Promise<EngineOps[K]['response']>
  async handle(request: EngineRequest): Promise<EngineOps[EngineOp]['response']> {
    if (request.op === 'scan') return this.scan(request.sources)
    if (request.op === 'query') {
      return buildReport(this.db, request.period, request.filter, request.now)
    }

    if (request.op === 'note') {
      this.notes.write(request.note)

      return null
    }

    if (request.op === 'places') return this.places(request.onlyUnresolved)
    if (request.op === 'forget') {
      // Идущий проход мог прочесть журнал до удаления: забыть - после того, как он записал.
      await this.scanning?.catch(() => undefined)
      forgetSession(this.db, request.provider, request.uuid)
      this.store.resetCache()

      return null
    }

    this.setProjects(request.rows)

    return null
  }

  close(): void {
    this.db.close()
  }

  /** Один проход за раз: второй вопрос ждёт идущий, а не читает те же байты рядом. */
  private scan(sources: readonly ScanSource[]): Promise<ScanResult> {
    this.scanning ??= this.runScan(sources).finally(() => {
      this.scanning = null
    })

    return this.scanning
  }

  private async runScan(sources: readonly ScanSource[]): Promise<ScanResult> {
    this.progress = { ...this.progress, running: true }
    this.onProgress({ ...this.progress })

    try {
      const result = await this.scanner.scan(sources, (step) => {
        this.progress = { ...this.progress, ...step }
        this.onProgress({ ...this.progress })
      })
      const now = Date.now()

      writeMeta(this.db, LAST_SCAN_KEY, String(now))
      if (!this.progress.firstPassDone) writeMeta(this.db, FIRST_PASS_KEY, String(now))

      this.progress = { ...this.progress, firstPassDone: true, lastScanAt: now }

      return result
    } finally {
      this.progress = { ...this.progress, running: false }
      this.onProgress({ ...this.progress })
    }
  }

  private places(onlyUnresolved: boolean): PlaceRow[] {
    const sql = `SELECT id, path, project, service FROM places${
      onlyUnresolved ? ' WHERE project IS NULL' : ''
    }`
    const rows = this.db.prepare(sql).all() as (Omit<PlaceRow, 'service'> & { service: number })[]

    return rows.map((row) => ({ ...row, service: row.service === 1 }))
  }

  private setProjects(rows: readonly PlaceProject[]): void {
    const update = this.db.prepare('UPDATE places SET project = ?, service = ? WHERE id = ?')

    inTransaction(this.db, () => {
      for (const row of rows) update.run(row.project, row.service ? 1 : 0, row.id)
    })
  }

  /**
   * Цены поменялись (PRICES_VERSION) - пересчитать стоимость ответов всех провайдеров тем же
   * правилом, что при записи (answerCostOf). Стоимость, которую записал сам провайдер, едет в
   * правило аргументом: у открытых моделей она и остаётся стоимостью - из токенов её не
   * восстановить, а таблицы IDE её не знают.
   */
  private repriceIfNeeded(): void {
    if (readMeta(this.db, PRICES_KEY) === PRICES_VERSION) return

    // Десять аргументов явно: SQLite узнаёт число аргументов функции по её length.
    this.db.function(
      'stats_cost',
      { deterministic: true },
      (provider, model, input, output, cacheRead, cacheWrite, cacheWrite1h, fast, ts, stored) =>
        answerCostOf(
          String(provider),
          String(model),
          {
            input: Number(input),
            output: Number(output),
            cacheRead: Number(cacheRead),
            cacheWrite: Number(cacheWrite),
            cacheWrite1h: Number(cacheWrite1h),
            fast: Number(fast) === 1,
            ts: Number(ts),
          },
          Number(stored),
        ),
    )
    inTransaction(this.db, () => {
      const update = this.db.prepare(
        `UPDATE answers SET cost = stats_cost(:provider, model, input, output, cache_read,
           cache_write, cache_write_1h, fast, ts, cost)
         WHERE session IN (SELECT id FROM sessions WHERE provider = :provider)`,
      )

      for (const provider of PROVIDER_IDS) update.run({ provider })
      writeMeta(this.db, PRICES_KEY, PRICES_VERSION)
    })
  }
}
