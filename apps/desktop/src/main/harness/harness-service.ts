import type { HarnessSync, HarnessState, HarnessLanguage } from '@shared/harness'
import { isHarnessLanguage, DEFAULT_HARNESS_LANGUAGE } from '@shared/harness'
import type { ProjectHarnessView } from '@shared/project-harness'
import { HARNESS_FILE } from '@shared/project-harness'

import type { HarnessDesk } from '../project-harness/harness-desk'
import type { JsonFile } from '../storage/json-file'
import { itemView, pendingOf, pendingJobs } from './harness-view'
import type { PendingJob } from './harness-view'
import { HarnessWatch } from './harness-watch'
import { SCAN_FRESH_MS } from './harness.constants'
import type { CardCache } from './cards/card-cache'
import { cardKey } from './cards/card-cache'
import type { SyncHost } from './cards/card-sync'
import { describe } from './cards/card-sync'
import type { WatchSpec, ScanContext, HarnessSource } from './scan/found-item'
import { hashOf } from './scan/harness-files'
import { scanHarness } from './scan/harness-scan'
import type { HarnessScan, ScannedItem } from './scan/harness-scan'
import type { HookScriptItem } from './scan/hook-scripts'
import { codexHookScripts } from './scan/hook-scripts'

/** Настройки вида на диске: язык карточек. */
export type HarnessSettings = { language: HarnessLanguage }

export type HarnessHost = {
  sources: readonly HarnessSource[]
  cards: CardCache
  settings: JsonFile<HarnessSettings>
  language: HarnessLanguage
  /** Контекст скана проекта: дома провайдеров, коннекторы проекта, файлы проекта. */
  context: (projectPath: string | null) => Promise<ScanContext>
  /** «Только проектный харнес» и HARNESS.md проекта (ADR 0319). */
  desk: HarnessDesk
  /** Настройку проекта поменяли: панелям и выбору провайдера - спросить заново. */
  onChanged: () => void
  /** Вопрос модели и папка для него - всё, кроме готовых карточек. */
  sync: Omit<SyncHost, 'onCards' | 'projectPath'>
  /** Новое состояние окну. */
  publish: (state: HarnessState) => void
}

type Scanned = {
  projectPath: string | null
  result: HarnessScan
  only: ProjectHarnessView | null
  /** Скрипты хуков Codex - карточке настройки; проект без неё - пусто (ADR 0320). */
  scripts: HookScriptItem[]
  at: number
  byId: Map<string, ScannedItem>
  fingerprint: string
}

const keyOf = (language: HarnessLanguage) => (item: ScannedItem) =>
  cardKey(item.kind, item.hash, language)

/** Отпечаток скана: поменялось ли то, что видит окно (элементы, содержимое, «не работает»). */
const fingerprintOf = (items: readonly ScannedItem[]): string =>
  hashOf(
    ...items.map(
      (item) =>
        `${item.id}:${item.hash}:${JSON.stringify(item.inactive)}:${JSON.stringify(item.notes)}:${item.sharedWith.join()}`,
    ),
  )

/**
 * Харнесс провайдеров (ADR 0185): скан без модели, карточки из кэша по содержимому, Sync только
 * нового и изменённого. Держит последний скан (проект открытого вида), язык карточек и ход
 * Sync; окну - состояние целиком после каждой перемены. Один Sync за раз: кнопка в это время
 * показывает ход, а не начинает второй.
 */
export class HarnessService {
  private scanned: Scanned | null = null
  private scanning: { projectPath: string | null; promise: Promise<Scanned> } | null = null
  private syncState: HarnessSync = { status: 'idle' }
  private syncAbort: AbortController | null = null
  /** Чей харнесс смотрит вид; undefined - вид закрыт, слежения нет. */
  private watched: string | null | undefined = undefined
  private readonly watcher = new HarnessWatch(() => void this.rescanWatched())
  private language: HarnessLanguage

  constructor(private readonly host: HarnessHost) {
    this.language = host.language
  }

  /** Состояние проекта; скан свежее пары секунд берётся как есть. */
  async state(projectPath: string | null): Promise<HarnessState> {
    return this.view(await this.scanFor(projectPath, false))
  }

  /** Вид открыт на проекте (null - без проекта) или закрыт (undefined): слежение за его папками. */
  async watch(projectPath: string | null | undefined): Promise<void> {
    this.watched = projectPath

    if (projectPath === undefined) {
      this.watcher.set([])

      return
    }

    const scanned = await this.scanFor(projectPath, false)

    // Пока шёл скан, вид могли закрыть или переключить на другой проект: слежение - за тем, что смотрят сейчас.
    if (this.watched === projectPath) this.watcher.set(scanned.result.watch)
  }

  /** Sync: описать новое и изменённое проекта. Уже идёт или описывать нечего - состояние как есть. */
  async sync(projectPath: string | null): Promise<HarnessState> {
    const scanned = await this.scanFor(projectPath, true)

    if (this.syncState.status === 'running') return this.view(scanned)

    const jobs = this.jobsOf(scanned)

    if (jobs.length === 0) {
      this.syncState = { status: 'idle' }

      return this.view(scanned)
    }

    this.syncState = { status: 'running', done: 0, total: jobs.length }
    this.syncAbort = new AbortController()
    void this.runSync(projectPath, jobs, this.language, this.syncAbort.signal)

    return this.view(scanned)
  }

  /** Человек поменял настройку или подтвердил версию: сделать и показать проект заново. */
  async change(
    projectPath: string,
    change: (desk: HarnessDesk) => Promise<void>,
  ): Promise<HarnessState> {
    await change(this.host.desk)
    this.host.onChanged()

    return this.view(await this.scanFor(projectPath, true))
  }

  /** Остановить Sync: готовые карточки остаются, остальные ждут следующего. */
  async cancel(projectPath: string | null): Promise<HarnessState> {
    this.syncAbort?.abort()

    return this.state(projectPath)
  }

  /** Язык карточек: карточки на нём - из кэша, остальные ждут Sync. */
  async setLanguage(projectPath: string | null, language: HarnessLanguage): Promise<HarnessState> {
    this.language = language
    await this.host.settings.write({ language }).catch((error: unknown) => {
      console.warn('[harness] the card language was not saved:', error)
    })

    return this.state(projectPath)
  }

  dispose(): Promise<void> {
    this.syncAbort?.abort()
    this.watcher.dispose()

    return this.host.cards.flush()
  }

  private view(scanned: Scanned): HarnessState {
    const { items, hookScripts, jobs } = this.described(scanned)

    // Отметки «карточкой пользовались» - на диск, но не чаще открытия вида.
    void this.host.cards.flush()

    return {
      projectPath: scanned.projectPath,
      items,
      language: this.language,
      pending: pendingOf(jobs),
      sync: this.syncState,
      only: scanned.only,
      hookScripts,
    }
  }

  private jobsOf(scanned: Scanned): PendingJob[] {
    return this.described(scanned).jobs
  }

  /** Скан с карточками: элементы вида, названия скриптов и то, что ждёт ИИ у тех и других. */
  private described(scanned: Scanned) {
    const keys = keyOf(this.language)
    const view = (item: ScannedItem) => itemView(item, keys(item), this.host.cards, this.language)
    const items = scanned.result.items.map(view)
    const scripts = scanned.scripts.map((script) => ({ ...script, view: view(script.item) }))
    const shared = scripts.filter((script) => script.isShared).map((script) => script.view)

    return {
      items,
      hookScripts: scripts.map((script) => ({
        command: script.command,
        name: script.view.name,
        title: script.view.card?.title ?? null,
      })),
      jobs: pendingJobs([...items, ...shared], scanned.byId, keys),
    }
  }

  private async runSync(
    projectPath: string | null,
    jobs: readonly PendingJob[],
    language: HarnessLanguage,
    signal: AbortSignal,
  ): Promise<void> {
    const owners = new Map(jobs.map((job) => [job.key, job.itemIds]))
    let done = 0
    const outcome = await describe(
      {
        ...this.host.sync,
        projectPath,
        onCards: (cards) => {
          for (const [key, card] of cards)
            this.host.cards.put(key, card, owners.get(key) ?? [], language)

          done += cards.size
          this.syncState = { status: 'running', done, total: jobs.length }
          void this.host.cards.flush()
          this.publishLatest()
        },
      },
      jobs,
      language,
      signal,
    )

    this.syncAbort = null
    this.syncState =
      outcome.failed && !signal.aborted
        ? {
            status: 'failed',
            failure: done > 0 ? 'partial' : (outcome.failure ?? 'provider'),
            failed: jobs.length - done,
          }
        : { status: 'idle' }
    await this.host.cards.flush()
    this.publishLatest()
  }

  /** Окну - состояние последнего скана: его проект и смотрит вид. */
  private publishLatest(): void {
    if (this.scanned) this.host.publish(this.view(this.scanned))
  }

  /** Слежение увидело запись: скан заново, окну - только если что-то поменялось. */
  private async rescanWatched(): Promise<void> {
    const projectPath = this.watched

    if (projectPath === undefined) return

    const before = this.scanned?.projectPath === projectPath ? this.scanned.fingerprint : null
    const scanned = await this.scanFor(projectPath, true)

    if (this.watched === projectPath) this.watcher.set(scanned.result.watch)
    if (scanned.fingerprint !== before) this.host.publish(this.view(scanned))
  }

  private async scanFor(projectPath: string | null, force: boolean): Promise<Scanned> {
    const known = this.scanned

    if (!force && known?.projectPath === projectPath && Date.now() - known.at < SCAN_FRESH_MS) {
      return known
    }

    if (this.scanning?.projectPath === projectPath) return this.scanning.promise

    const promise = this.runScan(projectPath)

    this.scanning = { projectPath, promise }

    try {
      return await promise
    } finally {
      if (this.scanning.promise === promise) this.scanning = null
    }
  }

  private async runScan(projectPath: string | null): Promise<Scanned> {
    const result = await scanHarness(this.host.sources, await this.host.context(projectPath))
    const only = projectPath === null ? null : await this.host.desk.view(projectPath)
    const scripts = only?.codexHooks ? codexHookScripts(result.items) : []
    const described = [...result.items, ...scripts.map((script) => script.item)]
    const scanned: Scanned = {
      projectPath,
      result: { ...result, watch: [...result.watch, ...harnessFileWatch(only, projectPath)] },
      only,
      scripts,
      at: Date.now(),
      byId: new Map(described.map((item) => [item.id, item])),
      fingerprint: hashOf(fingerprintOf(result.items), JSON.stringify(only)),
    }

    this.scanned = scanned

    return scanned
  }
}

/** HARNESS.md заводят и убирают мимо вида: строка файла на нём должна появиться и уйти сама. */
const harnessFileWatch = (
  only: ProjectHarnessView | null,
  projectPath: string | null,
): WatchSpec[] =>
  projectPath === null
    ? []
    : [{ dir: only?.origin ?? projectPath, recursive: false, names: [HARNESS_FILE] }]

/** Язык из файла настроек вида; нет или негодный - язык интерфейса. */
export const languageOf = (value: unknown): HarnessLanguage => {
  const language =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)['language']
      : null

  return isHarnessLanguage(language) ? language : DEFAULT_HARNESS_LANGUAGE
}
