import { randomUUID } from 'node:crypto'

import type { ConnectorAvailability } from '@shared/connector-availability'
import { isAvailableIn } from '@shared/connector-availability'
import { isBuiltInKind } from '@shared/connector-kinds'
import { runsCommand } from '@shared/connectors'
import type {
  ConnectorsState,
  AddToTypeRequest,
  AddConnectorError,
  UpdateTypeRequest,
  AddConnectorOutcome,
  AddConnectorRequest,
} from '@shared/connectors'
import { walkthroughMissing } from '@shared/walkthrough'

import type { AttachmentLink } from '../attachments/attachment-desk'
import type { BrowserRuntime } from '../browser/browser-runtime'
import type { DebugBarControl } from '../browser/debug-bar-control'
import type { ComputerRuntime } from '../computer/computer-runtime'
import type { SecretsLink } from '../secrets/secrets-link'
import type { WorkstationLink } from '../workstation/workstation-link'
import { CalendarConnectors } from './calendar-access'
import { ConnectorAccess } from './connector-access'
import { newConnector } from './connector-add'
import type { NewConnector } from './connector-add'
import { addRefusal, storeSecrets } from './connector-adding'
import { migrateRegistry } from './connector-migrate'
import { GoalConnectors } from './connector-probe'
import { ConnectorRegistry } from './connector-registry'
import { secretsKey } from './connector-secrets'
import { ConnectorSignIns } from './connector-sign-ins'
import { parseStoredConnectors } from './connector-store'
import { ConnectorTypeDesk } from './connector-type-desk'
import { typeView } from './connector-types'
import { connectorViews } from './connector-view'
import { ConnectorWords } from './connector-words'
import type { ConnectorsEvents, ConnectorsPlaces } from './connectors-service.types'
import { GatewayHost } from './gateway-host'
import { LiveConnectors } from './live-connectors'
import { adoptAiJob } from './ai/ai-adopt'
import { AiConnectorDesk } from './ai/ai-connector-desk'
import type { McpLaunch, GatewayLaunch } from './gateway/launches'
import { ImportDesk } from './import/import-desk'
import { signsInWithBrowser } from './kinds/sources'
import type { OutsideAccess } from './outside/outside-access'
import { outsideAccess } from './outside/outside-server'
import { BrowserDesk } from './kinds/browser/browser-desk'

/**
 * Коннекторы к приложениям (ADR 0028, 0029): реестр, живые коннекторы и локальный
 * MCP-шлюз, через который их видит провайдер - у каждого проекта свой набор. Входы - в
 * ConnectorAccess. Состояние живёт здесь, окно получает его целиком после каждого
 * изменения. Ни один вход не связан с аккаунтом провайдера.
 */
export class ConnectorsService {
  /** Что нужно поручениям (ADR 0080): свой сервер на шлюзе, сторожа, правило отправки. */
  readonly goals: GoalConnectors
  private readonly live: LiveConnectors
  private readonly access: ConnectorAccess
  private readonly gateway: GatewayHost
  /** Работы ИИ над новыми коннекторами (ADR 0050). */
  readonly ai: AiConnectorDesk
  /** Перенос MCP-серверов из конфига Claude Code. */
  readonly imports: ImportDesk
  private readonly browser: BrowserDesk
  /** Перезапуск браузера без плашки отладчика по кнопке окна (ADR 0180). */
  readonly debugBar: Pick<DebugBarControl, 'restart' | 'cancel'>
  private readonly types: ConnectorTypeDesk
  /** Вход в IDE снаружи (ADR 0090): сервер workstation на постоянном порту с ключом. */
  readonly outside: OutsideAccess
  /** Что нужно календарю (ADR 0114): вход Google без модели, шлюз с допуском для чтения ИИ. */
  readonly calendar: CalendarConnectors
  /** Входы по кнопкам окна: войти, выйти, ключ, свой клиент Google. */
  readonly signIns: ConnectorSignIns
  /** Что человек говорит модели о коннекторе: описание, алиасы, инструкции по проектам. */
  readonly words: ConnectorWords

  /** Мост в Chrome: проверки заданий (ADR 0241), конец звонка (ADR 0273), живая картинка (ADR 0310). */
  get browserBridge(): Pick<BrowserRuntime, 'talk' | 'checks' | 'live'> {
    return this.places.browser
  }

  private constructor(
    private readonly registry: ConnectorRegistry,
    private readonly places: ConnectorsPlaces,
    private readonly events: ConnectorsEvents,
  ) {
    this.live = new LiveConnectors(
      registry,
      places,
      () => this.access,
      () => this.broadcast(),
      () => this.goals.gate,
    )
    this.access = new ConnectorAccess({
      registry,
      vault: places.vault,
      live: (id) => this.live.get(id),
      openExternal: events.openExternal,
      pickGoogleClientFile: events.pickGoogleClientFile,
      serverChanged: events.onServerChanged,
      changed: () => this.broadcast(),
    })
    this.gateway = new GatewayHost(
      registry,
      (id) => this.live.get(id),
      places.mcpConfigDir,
      places.version,
      this.live,
      () => places.secrets.scrub(),
    )
    this.goals = new GoalConnectors(registry, (id) => this.live.get(id), this.gateway)
    this.calendar = new CalendarConnectors(
      registry,
      (id) => this.live.get(id),
      this.gateway,
      () => this.access.googleClient(),
    )
    this.signIns = new ConnectorSignIns({
      registry,
      access: this.access,
      state: () => this.getState(),
      broadcast: () => this.broadcast(),
      changedServer: (id) => this.changedServer(id),
    })
    this.words = new ConnectorWords({
      registry,
      state: () => this.getState(),
      changedServer: (id) => this.changedServer(id),
    })

    this.imports = new ImportDesk({
      serverNames: () => registry.serverNames(),
      add: this.addQuietly,
      projectPaths: places.projectPaths,
      shellEnv: places.shellEnv,
      outsidePort: places.outsidePort,
    })

    this.ai = new AiConnectorDesk({
      open: places.chats,
      file: places.aiJobsFile,
      candidates: () => this.imports.candidates(),
      changed: () => this.broadcast(),
      onFeed: events.onAiJobFeed,
      adopt: (job) => adoptAiJob(job, { registry, imports: this.imports, add: this.addQuietly }),
      adopted: events.onAiJobAdded,
    })
    this.browser = new BrowserDesk(places.browser, registry)
    this.debugBar = places.browser.debugBar
    this.outside = outsideAccess(places, registry, this.live, () => this.broadcast())
    this.types = new ConnectorTypeDesk({
      registry,
      vault: places.vault,
      serverChanged: events.onServerChanged,
      remove: (id) => this.remove(id),
      addOutcome: (result) => this.addOutcome(result),
    })

    for (const connector of registry.connectors) this.live.attach(connector)
  }

  static async load(
    places: ConnectorsPlaces,
    events: ConnectorsEvents,
  ): Promise<ConnectorsService> {
    // Реестра на диске не было никогда - чистая установка (ADR 0176); битый файл - не она.
    const fresh = !(await places.file.exists())
    const registry = new ConnectorRegistry(
      parseStoredConnectors(await places.file.read()),
      places.file,
    )

    await migrateRegistry(registry, places.vault, { fresh })

    return new ConnectorsService(registry, places, events)
  }

  /**
   * Поднять шлюз до первого процесса провайдера (сбой - разговоры без коннекторов) и вернуть
   * работы ИИ с диска.
   */
  async start(): Promise<void> {
    await this.ai.load()
    try {
      await this.gateway.start()
    } catch (error) {
      console.warn('[connectors] шлюз не поднялся', error)
    }

    for (const live of this.live.all()) void live.refresh()

    await this.outside.load()
    this.browser.sync()
    // Готовое до перезапуска IDE добавляется теперь, когда коннекторы подняты (ADR 0086).
    this.ai.adoptReady()
  }

  /** Сессии браузера закрываются раньше моста: им ещё отпускать вкладки в Chrome. */
  async stop(): Promise<void> {
    this.ai.dispose()
    await this.outside.stop()
    await this.live.disposeAll()
    await this.gateway.stop()
    await this.browser.stop()
    this.places.computer.stop()
  }

  /** Связь коннектора самой IDE (ADR 0090): в неё встают сценарии, задания и панели. */
  get workstation(): WorkstationLink {
    return this.places.workstation
  }

  /** Связь с хранилищем секретов (ADR 0168): в неё встанет хранилище, когда поднимется. */
  get secrets(): SecretsLink {
    return this.places.secrets
  }

  /** Полка проверенных файлов (ADR 0302): в неё встанет проверка, когда поднимется. */
  get attachments(): AttachmentLink {
    return this.places.attachments
  }

  /** Computer Use (ADR 0057): капсула зовёт его паузу и остановку, окно - разрешения. */
  get computer(): ComputerRuntime {
    return this.places.computer
  }

  /**
   * Конфиг `--mcp-config` для нового процесса разговора в этом проекте (gateway-host.ts);
   * own - чей это разговор, release - процесс кончился, end - разговор закрыт. Не записался -
   * ошибка: разговор поднимется без коннекторов.
   */
  mcpConfigFor(projectPath: string, ideServers: readonly string[] = []): Promise<McpLaunch | null> {
    return this.gateway.open(projectPath, ideServers)
  }

  /** Ключ шлюза без файла - для процесса, который берёт серверы флагами (Codex). */
  gatewayFor(projectPath: string, ideServers: readonly string[] = []): GatewayLaunch | null {
    return this.gateway.openInMemory(projectPath, ideServers)
  }

  getState(): ConnectorsState {
    return {
      connectors: connectorViews(this.registry, (id) => this.live.get(id)),
      types: this.registry.types.map(typeView),
      google: this.access.googleState(),
      vault: this.places.vault.available,
      vaultReset: this.places.vault.wasReset,
      aiJobs: this.ai.list,
      browser: this.browser.state(),
      computer: this.places.computer.state(),
      outside: this.outside.state(),
    }
  }

  async add(request: AddConnectorRequest): Promise<AddConnectorOutcome> {
    // Walkthrough смотрит и действует Computer Use, страницу читает Browser (ADR 0134): без них
    // показу нечем работать.
    if (
      request.kind === 'walkthrough' &&
      walkthroughMissing(this.registry.connectors, null).length
    ) {
      return this.addOutcome('walkthrough-needs')
    }

    // Команда раскрывает ~ и $NAME, как в терминале: нужно окружение оболочки.
    const env = runsCommand(request.kind) ? await this.places.shellEnv() : {}
    const taken = { servers: this.registry.serverNames(), bases: this.registry.serverBases() }
    const ids = { connector: randomUUID(), type: randomUUID() }
    return this.addOutcome(newConnector(request, ids, taken, env))
  }

  /** Ещё одно подключение своего типа «несколько раз» (ADR 0034). */
  addToType(request: AddToTypeRequest): Promise<AddConnectorOutcome> {
    return this.types.addToType(request)
  }

  /** Удалить свой тип из каталога вместе с его подключениями. */
  async removeType(typeId: string): Promise<ConnectorsState> {
    await this.types.remove(typeId)

    return this.broadcast()
  }

  /** Имя своего типа и «несколько раз» (ConnectorTypeDesk.update). */
  async updateType(request: UpdateTypeRequest): Promise<ConnectorsState> {
    return (await this.types.update(request)) ? this.broadcast() : this.getState()
  }

  /**
   * Добавить готовый коннектор (форма или импорт): секреты - в хранилище, процессы проектов,
   * где он виден, - перезапустить, вход в браузере - начать. Отказ - кодом.
   */
  async addPrepared(
    prepared: NewConnector,
    { signIn = true }: { signIn?: boolean } = {},
  ): Promise<AddConnectorOutcome['error']> {
    const { connector, type } = prepared
    const refusal = addRefusal(prepared, this.places.vault, this.access.googleClient() !== null)

    if (refusal) return refusal

    await storeSecrets(prepared, this.places.vault)
    await this.registry.add(connector, type?.stored ?? null)

    const live = this.live.attach(connector)

    this.events.onServersChanged((path) => isAvailableIn(connector.availability, path))
    this.browser.sync()

    if (!signsInWithBrowser(connector)) void live.refresh()
    else if (signIn) this.access.signIn(connector)

    return null
  }

  /**
   * Удалить коннектор. Сначала он пропадает из реестра и из живых - шлюз сразу отвечает
   * «нет такого сервера», и вызов посреди удаления не поднимет процесс команды заново, -
   * потом гасятся источники, отзывается вход и стираются секреты.
   */
  async remove(id: string): Promise<ConnectorsState> {
    const connector = this.registry.find(id)

    // Встроенный (уведомления IDE, ADR 0069) не удаляется: IDE завела бы его снова на запуске.
    if (!connector || isBuiltInKind(connector.kind)) return this.getState()

    const removing = this.registry.remove(id)

    await this.access.release(connector)
    await this.live.detach(id)
    await this.places.vault.forgetPrefix(secretsKey(id)).catch(() => undefined)
    await removing
    this.events.onServersChanged((path) => isAvailableIn(connector.availability, path))
    this.browser.sync()

    await this.types.afterRemoved(connector.typeId)

    return this.broadcast()
  }

  /** В каких проектах коннектор виден: перезапуск - только там, где это поменялось. */
  async setAvailability(id: string, availability: ConnectorAvailability): Promise<ConnectorsState> {
    const connector = this.registry.find(id)

    if (!connector) return this.getState()

    await this.registry.update(id, { availability })
    this.events.onServersChanged(
      (path) => isAvailableIn(connector.availability, path) !== isAvailableIn(availability, path),
    )

    return this.broadcast()
  }

  /** Выключенный коннектор гасит свои процессы команд; включённый - перечитывает инструменты. */
  async setEnabled(id: string, enabled: boolean): Promise<ConnectorsState> {
    await this.registry.update(id, { enabled })

    if (enabled) await this.live.get(id)?.refresh()
    else await this.live.get(id)?.suspend()

    this.browser.sync()

    return this.changedServer(id)
  }

  async setToolEnabled(id: string, tool: string, enabled: boolean): Promise<ConnectorsState> {
    const connector = this.registry.find(id)

    if (connector) {
      await this.registry.update(id, {
        toolOverrides: { ...connector.toolOverrides, [tool]: enabled },
      })
    }

    return this.changedServer(id)
  }

  /** По кнопке человека: снять пометку «вход пропал» и попробовать снова. */
  async refresh(id: string): Promise<ConnectorsState> {
    await this.live.get(id)?.refresh(true)

    return this.changedServer(id)
  }

  /** Добавить без входа в браузере: его начинает только человек (перенос, готовое от ИИ). */
  private readonly addQuietly = (prepared: NewConnector) =>
    this.addPrepared(prepared, { signIn: false })

  /** Ответ на добавление: готовое - в реестр и окну, отказ - кодом. */
  private async addOutcome(result: NewConnector | AddConnectorError): Promise<AddConnectorOutcome> {
    const error = typeof result === 'string' ? result : await this.addPrepared(result)

    if (error || typeof result === 'string') return { state: this.getState(), error, id: null }

    return { state: this.broadcast(), error: null, id: result.connector.id }
  }

  private changedServer(id: string): ConnectorsState {
    const connector = this.registry.find(id)

    if (connector) this.events.onServerChanged(connector.serverName)

    return this.broadcast()
  }

  private broadcast(): ConnectorsState {
    const state = this.getState()

    this.events.onState(state)

    return state
  }
}
