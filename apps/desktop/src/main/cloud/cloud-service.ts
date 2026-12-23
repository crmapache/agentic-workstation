import type { CloudState, CloudKeyOutcome } from '@shared/cloud'

import type { PairRequest } from '@agentic-workstation/cloud-protocol/account-api'
import type { CloudAccount } from '@agentic-workstation/cloud-protocol/node-account'
import {
  accountOf,
  accountIdOf,
  parseAccountKey,
  formatAccountKey,
  newAccountSecret,
} from '@agentic-workstation/cloud-protocol/node-account'
import { openRecord, sealRecord } from '@agentic-workstation/cloud-protocol/node-seal'
import type { SigningPair } from '@agentic-workstation/cloud-protocol/node-signer'

import type { JsonFile } from '../storage/json-file'
import type { CloudBook } from './cloud-books'
import type { CloudSigner, CloudTransport } from './cloud-client'
import type { CloudKeys } from './cloud-keys'
import type { CloudPages } from './cloud-pages'
import type { CloudFiles, PartTransport } from './cloud-parts'
import { cloudFilesOf } from './cloud-parts'
import type { SyncReport } from './cloud-sync'
import { CloudSync } from './cloud-sync'

/** Настройки облака этого компьютера: ключ - в хранилище секретов, здесь только отметки. */
export type StoredCloud = { enabled: boolean; keySaved: boolean }

export type CloudServiceOptions = {
  keys: CloudKeys
  file: JsonFile<StoredCloud>
  /** Книги одним аккаунтом: трекер и хранилище секретов (CloudBooks). */
  book: CloudBook
  transportFor: (signer: CloudSigner) => CloudTransport
  /** Части файлов комментариев (ADR 0236); без них файлы остаются на этом компьютере. */
  partsFor?: (signer: CloudSigner) => PartTransport
  /** Публичные страницы артефактов (ADR 0279). */
  pagesFor?: (signer: CloudSigner) => CloudPages
  onState: (state: CloudState) => void
  /** Показать ключ человеку окном главного процесса; true - он сказал, что сохранил его. */
  revealKey: (key: string) => Promise<boolean>
  /** Спросить человека, переходить ли на другой аккаунт (from null - старого ключа нет). */
  confirmSwitch: (from: string | null, to: string) => Promise<boolean>
  /** Облако включено по умолчанию; копия IDE для проверок без своего адреса - выключено. */
  enabledByDefault?: boolean
  /** Удачный заход синхронизации: книга сверена с облаком на момент его начала (startedAt). */
  onSynced?: (startedAt: number) => void
  /**
   * Копия может устареть, пока заход не удастся: синхронизация поднимается (старт, включение,
   * другой ключ), связь пропала или компьютер проснулся (wake). Зовётся до начала захода.
   */
  onStale?: () => void
  /** Облако выключено или не может работать (нет ключа): сверяться не с чем, своя книга - правда. */
  onLocal?: () => void
  /** К публичным страницам аккаунта новые слова: счётчик комментариев. */
  onPages?: (revision: number) => void
  /** Паузы и ожидание синхронизации - тестам покороче. */
  sync?: { waitSeconds?: number; backoffMs?: readonly number[] }
}

/**
 * Поднятое подключение: аккаунт, ключ этого компьютера и жизнь. Служба аккаунта (account-service.ts)
 * узнаёт о нём, чтобы назвать компьютер и отвечать новым.
 */
export type CloudConnection = { account: CloudAccount; device: SigningPair | null }

/** Как перейти в другой аккаунт: какие книги отдать ему, а какие оставить только здесь (ADR 0276). */
export type JoinChoice = (book: CloudBook) => boolean

/**
 * Облако IDE (ADR 0102): ключ аккаунта создаётся сам при первом запуске, и доска сразу
 * уезжает в облако шифром. Окно ключа не видит: показывает его человеку окно главного процесса,
 * а чужой ключ (второй компьютер) приходит строкой и принимается только после ответа человека в
 * системном окне. Без связки ключей облако не включается: секрет открытым текстом на диск не
 * ляжет. Ключ пропал (связка ключей сменилась), а книга уже жила в аккаунте - нового тихо не
 * заводится: тогда машины молча разошлись бы по разным аккаунтам.
 */
export class CloudService {
  private account: CloudAccount | null = null
  private device: SigningPair | null = null
  /** Жизнь подключения: смена аккаунта обрывает и запросы записей, и начатую отправку файлов. */
  private life = new AbortController()
  private readonly followers = new Set<{
    onConnect: (connection: CloudConnection | null) => void
    onPairing: (request: PairRequest | null) => void
  }>()
  private sync: CloudSync | null = null
  private report: SyncReport = {
    online: false,
    failure: null,
    lastSyncAt: null,
    startedAt: null,
  }
  /** Синхронизация уже пробовала: без связи это «offline», а не «connecting». */
  private tried = false
  /** Последнее состояние, ушедшее в окно: одинаковое второй раз не шлётся. */
  private sent = ''
  /** Ключ аккаунта пропал из хранилища: ждём ключ от человека или его «начать заново». */
  private lost = false

  private constructor(
    private readonly options: CloudServiceOptions,
    private prefs: StoredCloud,
  ) {
    options.book.onChange((change) => {
      if (change === 'local') this.sync?.kick()

      this.emit()
    })
  }

  static async load(options: CloudServiceOptions): Promise<CloudService> {
    const raw = (await options.file.read()) as Partial<StoredCloud> | null
    const service = new CloudService(options, {
      enabled: typeof raw?.enabled === 'boolean' ? raw.enabled : options.enabledByDefault !== false,
      keySaved: raw?.keySaved === true,
    })

    await service.connect()

    return service
  }

  state(): CloudState {
    const enabled = this.prefs.enabled
    const status = !enabled
      ? 'off'
      : !this.account
        ? 'error'
        : this.report.failure
          ? 'error'
          : !this.report.online
            ? this.tried
              ? 'offline'
              : 'connecting'
            : this.options.book.pending > 0
              ? 'syncing'
              : 'synced'

    return {
      status,
      accountId: this.account ? accountIdOf(this.account.publicKey) : null,
      keySaved: this.prefs.keySaved,
      lastSyncAt: this.report.lastSyncAt,
      pending: this.options.book.pending,
      failure:
        enabled && !this.account ? (this.lost ? 'keyLost' : 'noKeychain') : this.report.failure,
    }
  }

  /** Показать ключ аккаунта (его вводят на втором компьютере); скопировал - ключ сохранён. */
  async copyKey(): Promise<CloudState> {
    if (!this.account) return this.state()

    if (await this.options.revealKey(formatAccountKey(this.account.secret)))
      await this.savePrefs({ keySaved: true })

    this.emit()

    return this.state()
  }

  /**
   * Перейти на ключ другого компьютера: своя доска сольётся с его облаком. Только после «да»
   * человека в окне главного процесса - окно IDE само сменить аккаунт не может.
   */
  async useKey(text: string): Promise<CloudKeyOutcome> {
    const secret = parseAccountKey(text)

    if (!secret) return { ok: false, code: 'badKey' }
    if (!this.options.keys.available) return { ok: false, code: 'noKeychain' }

    const to = accountIdOf(accountOf(secret).publicKey)
    const from = this.account ? accountIdOf(this.account.publicKey) : null

    if (from === to) return { ok: true, state: this.state() }
    if (!(await this.options.confirmSwitch(from, to))) return { ok: false, code: 'cancelled' }

    return { ok: true, state: await this.join(secret, { keySaved: true }) }
  }

  /** Ключ пропал, и вернуть его нечем: новый аккаунт, доска этой машины уйдёт в него. */
  async startOver(): Promise<CloudKeyOutcome> {
    if (!this.options.keys.available) return { ok: false, code: 'noKeychain' }

    const secret = newAccountSecret()

    if (!(await this.options.confirmSwitch(null, accountIdOf(accountOf(secret).publicKey))))
      return { ok: false, code: 'cancelled' }

    return { ok: true, state: await this.join(secret, { keySaved: false }) }
  }

  /**
   * Перейти в аккаунт с этим ключом. keep говорит, какие книги остаются только здесь; без него своё
   * уходит в новый аккаунт целиком. Вопрос человеку уже задан тем, кто зовёт.
   */
  async join(
    secret: Buffer,
    prefs: { keySaved: boolean },
    keepHere?: JoinChoice,
  ): Promise<CloudState> {
    // Прежняя синхронизация и отправка файлов гаснут до смены ключа: их ответы - старому аккаунту.
    await this.close()
    await this.options.keys.replace(secret)
    await this.savePrefs({ ...prefs, enabled: true })
    await this.connect(keepHere)

    return this.state()
  }

  /** Новый пустой ключ вместо мёртвого (аккаунт удалён); синхронизация остаётся выключенной. */
  async forgetAccount(): Promise<void> {
    await this.close()
    await this.options.keys.replace(newAccountSecret())
    await this.savePrefs({ keySaved: false, enabled: false })
    await this.connect()
  }

  /** Книги этого компьютера уже живут в аккаунте с этим ключом: сводить нечего. */
  isHome(secret: Buffer): boolean {
    return this.options.book.belongsTo(accountIdOf(accountOf(secret).publicKey))
  }

  /** Подключение сейчас; null - облако выключено или без ключа. */
  get connection(): CloudConnection | null {
    return this.account && this.sync ? { account: this.account, device: this.device } : null
  }

  /** Следить за подключениями и просьбами новых компьютеров: одна служба аккаунта. */
  follow(follower: {
    onConnect: (connection: CloudConnection | null) => void
    onPairing: (request: PairRequest | null) => void
  }) {
    this.followers.add(follower)
    follower.onConnect(this.connection)
  }

  async setEnabled(enabled: boolean): Promise<CloudState> {
    await this.savePrefs({ enabled })
    await this.connect()

    return this.state()
  }

  /** Компьютер проснулся: за сон копия могла устареть - новый заход сейчас, не дожидаясь забора. */
  wake() {
    if (!this.sync) return

    this.options.onStale?.()
    this.sync.kick()
  }

  /**
   * Части файлов текущего аккаунта (ADR 0236); null - облако выключено или без ключа: файлы ждут
   * на этом компьютере. Берётся на каждый заход: смена ключа меняет и шифр частей.
   */
  files(): CloudFiles | null {
    const { account, sync } = this
    const parts = account && sync ? this.options.partsFor?.(this.signer(account)) : undefined

    return account && parts ? cloudFilesOf(account, parts) : null
  }

  /** Публичные страницы текущего аккаунта; null - облако выключено или без ключа. */
  pages(): CloudPages | null {
    const { account, sync } = this

    return account && sync ? (this.options.pagesFor?.(this.signer(account)) ?? null) : null
  }

  /** Погасить синхронизацию и дождаться конца её захода. */
  async close() {
    const sync = this.sync

    this.sync = null
    this.life.abort()
    await sync?.stop()
  }

  private signer(account: CloudAccount): CloudSigner {
    return { account, life: this.life.signal, ...(this.device && { device: this.device }) }
  }

  /** Поднять синхронизацию с текущим ключом (или погасить, если облако выключено). */
  private async connect(keepHere?: JoinChoice) {
    await this.close()
    this.life = new AbortController()
    this.account = null
    this.lost = false
    this.report = { online: false, failure: null, lastSyncAt: null, startedAt: null }
    this.tried = false

    if (this.prefs.enabled) {
      const account = await this.loadAccount()

      if (account) {
        const accountId = accountIdOf(account.publicKey)

        if (!this.options.book.belongsTo(accountId))
          this.options.book.switchAccount(accountId, keepHere)

        this.account = account
        this.device = await this.options.keys.device()
        this.sync = new CloudSync({
          collection: this.options.book,
          transport: this.options.transportFor(this.signer(account)),
          seal: {
            seal: (id, text) => sealRecord(account.sealKey, id, text),
            open: (id, blob) => openRecord(account.sealKey, id, blob),
          },
          onReport: (report) => {
            if (report.online && report.startedAt !== null)
              this.options.onSynced?.(report.startedAt)
            else if (!report.online && this.report.online) this.options.onStale?.()

            this.report = report
            this.tried = true
            this.emit()
          },
          onPairing: (request) => {
            for (const follower of this.followers) follower.onPairing(request)
          },
          onPages: (revision) => this.options.onPages?.(revision),
          ...this.options.sync,
        })
        // Устаревшей копия становится до начала первого захода: его удача её и откроет.
        this.options.onStale?.()
        this.sync.start()
      }
    }

    if (!this.sync) this.options.onLocal?.()

    for (const follower of this.followers) follower.onConnect(this.connection)

    this.emit()
  }

  private async loadAccount(): Promise<CloudAccount | null> {
    const { keys, book } = this.options
    const account = keys.account()

    if (account) return account
    if (!keys.available) return null

    // Книга уже жила в аккаунте или хранилище пришлось отложить - ключ потерян, а не новый.
    if (book.account !== null || keys.wasReset) {
      this.lost = true

      return null
    }

    return keys.create()
  }

  private async savePrefs(change: Partial<StoredCloud>) {
    this.prefs = { ...this.prefs, ...change }
    await this.options.file.write(this.prefs)
  }

  private emit() {
    const state = this.state()
    const text = JSON.stringify(state)

    if (text === this.sent) return

    this.sent = text
    this.options.onState(state)
  }
}
