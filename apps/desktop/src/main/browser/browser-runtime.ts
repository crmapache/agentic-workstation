import { rm } from 'node:fs/promises'
import { join } from 'node:path'

import type { BrowserState, DebugBarState, BrowserSetupFailure } from '@shared/connectors'

import { IS_WINDOWS } from '../platform'
import { BrowserChecksLink } from './browser-checks'
import { BrowserHub } from './browser-hub'
import { BrowserLive } from './browser-live'
import type { BrowserPlaces } from './browser-places'
import type { ChromeLookup, ProfileOpening, ChromeProfileEntry } from './chrome-profiles'
import { fileQuitAsks } from './debug-bar-asks'
import { DebugBarControl } from './debug-bar-control'
import type { DebugBarPorts } from './debug-bar-control'
import {
  launchBrowser,
  isProcessAlive,
  handOffRelaunch,
  askBrowserToQuit,
} from './debug-bar-launch'
import { listBrowserProcesses } from './debug-bar-processes'
import { ensureBridgeKey } from './hub-auth'
import { LiveTalk } from './live-talk'
import { installBridge, uninstallBridge } from './native-host-install'
import type { BridgeSource } from './native-host-install'

export type BrowserRuntimeOptions = {
  places: BrowserPlaces
  /** Собранные host.js и расширение рядом с IDE; не собраны - null. */
  source: () => BridgeSource | null
  /** Бинарник IDE: он исполняет host как Node. */
  execPath: string
  ideVersion: string
  /** Куда класть манифесты host: папки браузеров человека или папка теста. */
  manifestDirs: () => string[]
  /** Профиль Chrome копии расширения по её ключу (ADR 0052); нет - имена не ищутся. */
  identify?: ((profileKey: string) => Promise<ChromeLookup>) | undefined
  /** Все профили браузеров человека - для выбора профиля проекта; нет - только подключённые. */
  listProfiles?: (() => Promise<ChromeProfileEntry[]>) | undefined
  /** Открыть окно браузера в закрытом профиле по имени (ADR 0053); нет - не открываем. */
  openProfile?: ((name: string) => Promise<ProfileOpening>) | undefined
  changed: () => void
}

/** Моста нет - и плашки показывать не для чего. */
const NO_DEBUG_BAR: DebugBarState = { browsers: [], restart: null, failure: null }

/**
 * Настоящие процессы машины: браузеры с host этой IDE, выход, запуск, общий файл перезапусков и
 * помощник, который ждёт за IDE, если она выходит посреди перезапуска.
 */
const systemDebugBar = (places: BrowserPlaces, changed: () => void): DebugBarPorts => ({
  list: () => listBrowserProcesses(join(places.hostDir, 'host.js')),
  askToQuit: askBrowserToQuit,
  isAlive: isProcessAlive,
  launch: launchBrowser,
  asks: fileQuitAsks(places.restartsFile),
  self: process.pid,
  handOff: handOffRelaunch,
  changed,
})

/**
 * Мост браузера одной IDE (ADR 0040): сокет для расширений (BrowserHub) и установка host и
 * расширения. Ставится, только когда у человека есть коннектор Browser, - не на каждом старте
 * у всех: при старте с включённым коннектором ставится заново (после обновления IDE в папке
 * должна быть новая сборка), удаление коннектора мост убирает.
 */
export class BrowserRuntime {
  readonly hub: BrowserHub
  /** Чтение вкладок проверками заданий (ADR 0241): ставит источник коннектора Browser. */
  readonly checks = new BrowserChecksLink()
  /** Звонок с агентом (ADR 0273): о нём говорит ide-features, слушает источник коннектора. */
  readonly talk = new LiveTalk()
  /** Живая картинка вкладки агента (ADR 0310): кормит её агент, смотрят окно и телефон. */
  readonly live = new BrowserLive()
  /** Плашка «started debugging this browser» и перезапуск браузера без неё (ADR 0180). */
  readonly debugBar: DebugBarControl
  private installed = false
  private failure: BrowserSetupFailure | null = null
  private extensionBuild: string | null = null
  /** Имена профилей Chrome не прочитать: macOS не пускает IDE в данные Chrome (ADR 0052). */
  private namesDenied = false
  /** Все профили браузеров человека, как их прочли последний раз. */
  private chromeProfiles: ChromeProfileEntry[] = []
  /** Установка или удаление в пути: следующее ждёт предыдущее, они не пересекаются. */
  private work: Promise<void> = Promise.resolve()

  constructor(private readonly options: BrowserRuntimeOptions) {
    this.hub = new BrowserHub({
      channel: options.places.channel,
      ideVersion: options.ideVersion,
      extensionBuild: () => this.extensionBuild,
      identify: options.identify ? (profileKey) => this.lookup(profileKey) : undefined,
    })
    this.hub.onProfiles(() => {
      options.changed()
      void this.refreshChromeProfiles()
    })
    this.debugBar = new DebugBarControl(systemDebugBar(options.places, options.changed))
    // Профиль подключился или ушёл - его host запущен или погас: браузеры перечитываются.
    this.hub.onLink(() => this.debugBar.refreshSoon())
  }

  /** Поставить мост и открыть сокет. Ошибку не бросает - она в state().failure. */
  enable(): Promise<void> {
    return this.queue(() => this.install())
  }

  /**
   * Убрать мост: сокет закрыт, манифесты host, копия host и файл сокета удалены. Папка
   * расширения остаётся. Повторный вызов и вызов без моста ничего не ломают: так на старте
   * подчищается мост прошлых запусков, если коннектора уже нет.
   */
  remove(): Promise<void> {
    return this.queue(async () => {
      await this.hub.stop()

      const { places } = this.options

      await uninstallBridge(places, this.options.manifestDirs()).catch((error: unknown) =>
        console.warn('[browser] мост не убран', error),
      )

      if (places.socketPath) await rm(places.socketPath, { force: true }).catch(() => undefined)

      const changed = this.installed || this.failure !== null

      this.installed = false
      this.failure = null

      if (changed) this.options.changed()
    })
  }

  async stop(): Promise<void> {
    await this.debugBar.dispose()
    await this.hub.stop()
  }

  state(): BrowserState {
    return {
      installed: this.installed,
      extensionDir: this.installed ? this.options.places.extensionDir : null,
      profiles: this.hub.profiles().map(({ key, name, chromeProfile, browser, version }) => ({
        key,
        name,
        chromeProfile,
        browser,
        version,
      })),
      failure: this.failure,
      namesDenied: this.namesDenied,
      chromeProfiles: this.chromeProfiles,
      debugBar: this.installed ? this.debugBar.state() : NO_DEBUG_BAR,
    }
  }

  /**
   * Поиск профиля Chrome для связи: имя - ей, «система не пустила» - окну, которое попросит
   * дать IDE полный доступ к диску (ADR 0052).
   */
  private async lookup(profileKey: string): Promise<string | null> {
    const found = (await this.options.identify?.(profileKey)) ?? { name: null, denied: false }

    if (found.denied !== this.namesDenied) {
      this.namesDenied = found.denied
      this.options.changed()
    }

    return found.name
  }

  /**
   * Перечитать профили браузеров: при каждом подключении и уходе копии расширения - человек мог
   * завести профиль или поставить расширение. Поменялось - окну новое состояние.
   */
  private async refreshChromeProfiles(): Promise<void> {
    const listed = (await this.options.listProfiles?.().catch(() => null)) ?? null

    if (!listed || JSON.stringify(listed) === JSON.stringify(this.chromeProfiles)) return

    this.chromeProfiles = listed
    this.options.changed()
  }

  /** Открыть окно браузера в профиле по имени: агенту нужен профиль, который сейчас закрыт. */
  openProfile(name: string): Promise<ProfileOpening> {
    return this.options.openProfile?.(name) ?? Promise.resolve('failed')
  }

  private queue(task: () => Promise<void>): Promise<void> {
    this.work = this.work.then(task, task)

    return this.work
  }

  private async install(): Promise<void> {
    const { places } = this.options
    const socketPath = places.socketPath

    this.failure = null

    if (!socketPath) {
      console.warn('[browser] путь сокета не укладывается в предел unix-сокета')
      this.failure = 'socket-path'
      this.options.changed()

      return
    }

    // Ключ моста - на Windows (ADR 0048): канал там не закрыт правами файла, host и IDE
    // проверяют друг друга. На маке сокет закрыт правами, и ключа нет.
    const bridgeKey = IS_WINDOWS
      ? await ensureBridgeKey(places.hostDir).catch((error: unknown) => {
          console.warn('[browser] ключ моста не записался', error)

          return null
        })
      : null

    // Установка - до сокета. Host живёт с прошлого запуска IDE и подключается, едва сокет откроется, а
    // сборку расширение узнаёт только из ответа на это подключение: не успели - старое расширение
    // работает дальше, и всё, чего оно не умеет, молча пропадает (ADR 0040).
    await this.installFiles(socketPath, bridgeKey?.path)

    try {
      if (IS_WINDOWS && !bridgeKey) throw new Error('нет ключа моста')

      await this.hub.start(socketPath, bridgeKey?.key)
    } catch (error) {
      console.warn('[browser] сокет для расширений не открылся', error)
      this.failure = 'socket-failed'
    }

    this.options.changed()
    void this.refreshChromeProfiles()
  }

  /** Положить host, расширение и манифесты на место и запомнить сборку расширения. */
  private async installFiles(socketPath: string, keyPath: string | undefined): Promise<void> {
    const source = this.options.source()

    if (!source) {
      console.warn('[browser] рядом с IDE нет собранного host или расширения')
      this.failure = 'extension-missing'

      return
    }

    try {
      this.extensionBuild = await installBridge(
        source,
        { ...this.options.places, socketPath },
        this.options.execPath,
        this.options.manifestDirs(),
        keyPath,
      )
      this.installed = true
    } catch (error) {
      console.warn('[browser] мост в Chrome не установился', error)
      this.failure = 'install-failed'
    }
  }
}
