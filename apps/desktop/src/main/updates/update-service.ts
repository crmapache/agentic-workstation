import { rm } from 'node:fs/promises'
import { join, dirname } from 'node:path'

import { powerMonitor } from 'electron'
import { gt } from 'semver'

import type { UpdateStatus, ManualUpdateReason } from '@shared/updates'

import { IS_WINDOWS } from '../platform'
import { findAppBundle, getManualUpdateReason, readDesignatedRequirement } from './app-bundle'
import { downloadAsset, fetchUpdateManifest } from './update-download'
import { UpdateError } from './update-error'
import { scheduleSwap, unpackUpdate, verifyUpdate, removeBundleDir } from './update-installer'
import { appendUpdateLog } from './update-log'
import type { UpdateAsset, UpdateManifest } from './update-manifest'
import {
  STAGING_DIR_NAME,
  UPDATE_ASSET_KEY,
  CHECK_INTERVAL_MS,
  INSTALLER_WAIT_MS,
  FIRST_CHECK_DELAY_MS,
  RESUME_CHECK_DELAY_MS,
} from './update.constants'
import { browserHostKeys } from './win-install-watch'
import { watchInstaller, verifyInstaller } from './win-update'

export type UpdateServiceOptions = {
  feedUrl: string
  currentVersion: string
  isPackaged: boolean
  executablePath: string
  downloadsDir: string
  logPath: string
  /**
   * Переменные окружения NAME=value для новой версии после перезапуска: профиль, в котором шло
   * обновление, и окно сбоку у копии агента. Пусто - перезапуск как обычно.
   */
  relaunchEnv: readonly string[]
  /** Открыть новую версию в фоне, не поверх окон человека: копия агента (WINDOW_ASIDE_ENV). */
  relaunchInBackground: boolean
  /**
   * Имя native host браузера этой IDE (ADR 0040). На Windows его регистрация снимается на время
   * установки: иначе Chrome поднимает host - exe IDE из папки установки - снова и снова (ADR 0124).
   */
  browserHostName: string
  onStatus: (status: UpdateStatus) => void
  /** Выйти из приложения, чтобы подмена могла начаться. */
  quit: () => void
}

/** Найденная новая версия и то, как её можно поставить. */
type Offer = {
  manifest: UpdateManifest
  asset: UpdateAsset
  manualReason: ManualUpdateReason | null
}

/**
 * Итог проверки - тому, кто о ней попросил (коннектор IDE, ADR 0182): показано ли уведомление, а
 * если нет - почему.
 */
export type UpdateCheck =
  /** Новая версия есть, уведомление о ней - в окне IDE. */
  | { kind: 'offered'; version: string }
  /** Новее нет, или у новой нет сборки для этой платформы. */
  | { kind: 'current'; latest: string }
  /** Новая есть, но человек отложил её до перезапуска IDE. */
  | { kind: 'dismissed'; version: string }
  /** Новая уже качается или ставится. */
  | { kind: 'busy'; version: string }
  /** Манифест не прочитался: нет сети, GitHub не ответил. */
  | { kind: 'unreachable'; error: string }

const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * Обновление приложения. Раз в 10 минут, после сна и по просьбе /build через коннектор IDE
 * смотрит манифест последнего релиза (ADR 0182); нашлась версия новее - сообщает окну. По
 * команде из окна качает zip, проверяет подпись, подменяет себя и перезапускается. Почему так, а не через
 * electron-updater, - docs/adr/0004-self-update.md. На Windows - установщик целиком с подписью
 * ключа выпуска, он ставит себя сам (ADR 0048).
 */
export class UpdateService {
  private status: UpdateStatus = { kind: 'idle' }
  private offer: Offer | null = null
  private dismissedVersion: string | null = null
  private lastProgressPercent = -1
  /** Проверка, которая идёт сейчас: таймер, сон и коннектор, совпавшие по времени, ждут её. */
  private pending: Promise<UpdateCheck> | null = null

  constructor(private readonly options: UpdateServiceOptions) {}

  start(): void {
    setTimeout(() => void this.check(), FIRST_CHECK_DELAY_MS)
    setInterval(() => void this.check(), CHECK_INTERVAL_MS)
    // Таймер во сне стоит, а выпуск мог выйти, пока крышка была закрыта. Сразу после
    // пробуждения сеть ещё поднимается, поэтому с паузой.
    powerMonitor.on('resume', () => {
      setTimeout(() => void this.check(), RESUME_CHECK_DELAY_MS)
    })
  }

  getStatus(): UpdateStatus {
    return this.status
  }

  get currentVersion(): string {
    return this.options.currentVersion
  }

  /**
   * Тихая проверка: нет сети или релизов - не повод тревожить человека, только
   * строка в журнале. Итог - для того, кто попросил проверить (коннектор IDE).
   */
  check(): Promise<UpdateCheck> {
    this.pending ??= this.lookup().finally(() => {
      this.pending = null
    })

    return this.pending
  }

  private async lookup(): Promise<UpdateCheck> {
    const busyBefore = this.busy()

    if (busyBefore) return busyBefore

    try {
      const manifest = await fetchUpdateManifest(this.options.feedUrl)
      const { version } = manifest
      const asset = manifest.assets[UPDATE_ASSET_KEY]

      if (!gt(version, this.options.currentVersion) || asset === undefined) {
        return { kind: 'current', latest: version }
      }

      if (version === this.dismissedVersion) return { kind: 'dismissed', version }
      // Уведомление о ней уже в окне (или сбой установки с повтором): проверка каждые 10 минут
      // не должна заново рассылать то же самое и стирать причину сбоя.
      if (this.offer?.manifest.version === version && this.isOfferShown()) {
        return { kind: 'offered', version }
      }

      const manualReason = await getManualUpdateReason(
        this.options.isPackaged,
        this.options.executablePath,
      )
      // Пока шёл запрос, человек мог нажать «Установить»: загрузку не перебиваем уведомлением.
      const busyAfter = this.busy()

      if (busyAfter) return busyAfter

      this.offer = { manifest, asset, manualReason }
      this.setStatus({
        kind: 'available',
        version,
        notes: manifest.notes,
        install: manualReason ? { mode: 'manual', reason: manualReason } : { mode: 'automatic' },
      })

      return { kind: 'offered', version }
    } catch (error) {
      console.warn('[updates] проверка не удалась:', describeError(error))

      return { kind: 'unreachable', error: describeError(error) }
    }
  }

  private busy(): UpdateCheck | null {
    const { status } = this

    return status.kind === 'downloading' || status.kind === 'installing'
      ? { kind: 'busy', version: status.version }
      : null
  }

  private isOfferShown(): boolean {
    return this.status.kind === 'available' || this.status.kind === 'failed'
  }

  /** Поставить найденную версию. Повторный вызов во время загрузки ничего не делает. */
  async install(): Promise<void> {
    const offer = this.offer

    if (offer === null || !this.isOfferShown() || offer.manualReason !== null) return
    if (IS_WINDOWS) return this.installOnWindows(offer)

    const { version } = offer.manifest
    const installedBundle = findAppBundle(this.options.executablePath)

    if (installedBundle === null) return

    const stagingDir = join(dirname(installedBundle), STAGING_DIR_NAME)
    const zipPath = join(this.options.downloadsDir, `agentic-workstation-${version}.zip`)

    try {
      this.lastProgressPercent = -1
      this.setStatus({ kind: 'downloading', version, progress: 0 })

      const requirement = await readDesignatedRequirement(installedBundle)

      if (requirement === null) {
        throw new UpdateError('signature', 'Не удалось прочитать подпись установленного приложения')
      }

      await downloadAsset(offer.asset, zipPath, (fraction) =>
        this.reportProgress(version, fraction),
      )

      const stagedBundle = await unpackUpdate(zipPath, stagingDir)

      await verifyUpdate(stagedBundle, requirement, version)
      await rm(zipPath, { force: true })

      this.setStatus({ kind: 'installing', version })
      scheduleSwap({
        installedBundle,
        stagedBundle,
        stagingDir,
        logPath: this.options.logPath,
        relaunchEnv: this.options.relaunchEnv,
        relaunchInBackground: this.options.relaunchInBackground,
      })
      this.options.quit()
    } catch (error) {
      // Уборка - по возможности: её сбой не должен заслонить настоящую причину.
      await Promise.allSettled([removeBundleDir(stagingDir), rm(zipPath, { force: true })])
      console.warn(`[updates] ${version} не встала:`, describeError(error))
      this.setStatus({
        kind: 'failed',
        version,
        reason: error instanceof UpdateError ? error.reason : 'install',
      })
    }
  }

  /**
   * Windows (ADR 0048, 0124): подпись ключа выпуска - до загрузки (без неё качать незачем),
   * установщик целиком, сторож, который запустит его после выхода IDE, и выход. Остальное -
   * установщик: поставит новую версию поверх и запустит её. Каждый шаг - в update.log: консоли у
   * собранной IDE на Windows нет, и другого следа сбоя не останется.
   */
  private async installOnWindows({ manifest, asset }: Offer): Promise<void> {
    const { version } = manifest
    const { downloadsDir, logPath, executablePath, browserHostName } = this.options
    const installer = join(downloadsDir, `agentic-workstation-${version}-setup.exe`)
    const log = (text: string) => appendUpdateLog(logPath, `${version}: ${text}`)

    try {
      this.lastProgressPercent = -1
      this.setStatus({ kind: 'downloading', version, progress: 0 })
      verifyInstaller(asset, version)
      await log(`downloading the installer to ${installer}`)
      await downloadAsset(asset, installer, (fraction) => this.reportProgress(version, fraction))
      await log(`downloaded and checked (${asset.size} bytes), starting the install watcher`)

      const watcher = await watchInstaller({
        version,
        installerPath: installer,
        appExe: executablePath,
        pid: process.pid,
        waitMs: INSTALLER_WAIT_MS,
        logPath,
        workDir: downloadsDir,
        hostKeys: browserHostKeys(browserHostName),
      })

      await log(`install watcher started (pid ${watcher ?? '?'}), the IDE quits`)
      this.setStatus({ kind: 'installing', version })
      this.options.quit()
    } catch (error) {
      await rm(installer, { force: true }).catch(() => undefined)
      console.warn(`[updates] ${version} не встала:`, describeError(error))
      await log(`not installed: ${describeError(error)}`)
      this.setStatus({
        kind: 'failed',
        version,
        reason: error instanceof UpdateError ? error.reason : 'install',
      })
    }
  }

  /** Отложить: до следующего запуска про эту версию не напоминаем. */
  dismiss(): UpdateStatus {
    if (this.status.kind === 'available' || this.status.kind === 'failed') {
      this.dismissedVersion = this.status.version
      this.setStatus({ kind: 'idle' })
    }

    return this.status
  }

  /** Прогресс уходит в окно по целым процентам, а не на каждый кусок загрузки. */
  private reportProgress(version: string, fraction: number) {
    const percent = Math.floor(fraction * 100)

    if (percent === this.lastProgressPercent) return

    this.lastProgressPercent = percent
    this.setStatus({ kind: 'downloading', version, progress: fraction })
  }

  private setStatus(status: UpdateStatus) {
    this.status = status
    this.options.onStatus(status)
  }
}
