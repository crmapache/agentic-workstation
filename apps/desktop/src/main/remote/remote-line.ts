import { hostname } from 'node:os'

import type { Conversation } from '@shared/claude'
import type { ProjectFileList } from '@shared/search'
import type { WorkspaceState } from '@shared/workspace'

import type { ClaudeService } from '../claude/claude-service'
import type { ScenarioService } from '../claude/scenario/scenario-service'
import type { SearchDesk } from '../claude/search/search-desk'
import { CommandDoor } from './agent/command-door'
import { Delivery } from './agent/delivery'
import { pushBody } from './agent/notify'
import { RemoteAgent } from './agent/remote-agent'
import type { PushReason } from './bridge/conversation-diff'
import { FactsDesk } from './bridge/facts-desk'
import { inventoryBody, openProjectKey, recentProjectKey } from './bridge/inventory'
import { ScenarioFacts } from './bridge/scenario-publish'
import type { SocketLike } from './link/relay-link'
import type { RemoteStore } from './store/remote-store'
import { FRAME_PUSH } from './wire/frame'

/** Сердцебиение линии и слив очереди. */
const BEAT_MS = 20_000

/** Начало хода, вопрос и ответ на него приходят за миллисекунды - список шлётся один раз. */
const INVENTORY_DEBOUNCE_MS = 200

export type LineDeps = {
  store: RemoteStore
  claude: ClaudeService
  scenarios: ScenarioService
  /** Поиск по разговорам (main/claude/search): телефону - тот же, что окну. */
  search: SearchDesk
  /** Файлы проекта для подсказки «@» - те же, что у «Поиска везде». */
  listFiles: (rootPath: string) => Promise<ProjectFileList>
  workspace: {
    getState: () => WorkspaceState
    openRecentProject: (rootPath: string) => Promise<WorkspaceState>
  }
  createSocket: (url: string) => SocketLike
  relayUrl: string
  onView: () => void
}

type Payload = Record<string, unknown>

/**
 * Удалённый доступ, пока он включён: агент на релее, мост к разговорам, кто что
 * получает, дверь для просьб телефона и факты проектов. Живёт от включения до
 * выключения (или смены релея) и уносит с собой всё, что держал.
 */
export class RemoteLine {
  readonly agent: RemoteAgent
  readonly delivery: Delivery
  private readonly door: CommandDoor
  private readonly facts: FactsDesk
  /** Сценарии телефону - фактами проекта (scenarios, scenarioQueue, scenarioLive, scenarioRun). */
  private readonly scenarioFacts: ScenarioFacts
  private readonly unwatch: () => void
  private readonly beat: NodeJS.Timeout
  private inventoryTimer: NodeJS.Timeout | null = null
  private flushTimer: NodeJS.Immediate | null = null
  /** Хвост очереди просьб каждого устройства - см. inOrder. */
  private readonly chains = new Map<string, Promise<void>>()
  /** Сколько устройств смотрело каждый проект в прошлый раз - статистике говорятся перемены. */
  private readonly watched = new Map<string, number>()

  constructor(private readonly deps: LineDeps) {
    const { claude, workspace, store } = deps

    this.agent = new RemoteAgent(
      {
        store,
        conversations: {
          conversations: () => claude.getState().conversations,
          held: (id) =>
            this.metaOf(id) ? claude.runtime(id).held.map((held) => held.pending) : [],
        },
        createSocket: deps.createSocket,
        relayUrl: () => deps.relayUrl,
        label: () => `Amazing IDE on ${hostname().split('.')[0] ?? 'this Mac'}`,
        onView: deps.onView,
        onPaired: () => claude.stats.collector.paired(),
      },
      {
        handle: (deviceId, payload) => this.handle(deviceId, payload),
        conversation: (conversationId, messages) =>
          this.delivery.conversation(conversationId, messages),
        inventoryChanged: () => this.scheduleInventory(),
        push: (conversationId, reason, target) => this.push(conversationId, reason, target),
        startedAgain: (deviceId) => this.delivery.forgetFacts(deviceId),
        forgotten: (deviceId) => {
          this.delivery.forget(deviceId)
          this.door.forget(deviceId)
        },
      },
    )
    this.delivery = new Delivery({
      queue: (deviceId, body) => {
        this.agent.queue(deviceId, body)
        this.flushSoon()
      },
      onTheLine: () => this.agent.onTheLine(),
      bridge: this.agent.bridge,
      projectKeyOf: (conversationId) => this.projectKeyOf(conversationId),
      openProjectKeys: () =>
        workspace.getState().projects.map((project) => openProjectKey(project.rootPath)),
      onWatchers: () => {
        this.noteWatchers()
        deps.onView()
      },
    })
    this.scenarioFacts = new ScenarioFacts(deps.scenarios, this.delivery)
    this.door = new CommandDoor({
      claude,
      scenarios: deps.scenarios,
      publishScenarios: (projectPath) => this.scenarioFacts.publish(projectPath),
      workspace,
      bridge: this.agent.bridge,
      delivery: this.delivery,
      limits: this.agent.limits,
      arrived: this.agent.arrived,
      search: deps.search,
      onPhoneAction: (projectPath) => claude.stats.collector.phoneAction(projectPath),
      reply: (deviceId, body) => this.agent.reply(deviceId, body),
      pathOf: (key) => this.pathOf(key),
    })
    this.facts = new FactsDesk(claude, workspace, this.delivery, deps.listFiles)
    this.unwatch = claude.actions.watchers.add({
      onCliMessage: (conversationId, message) => this.agent.bridge.onCli(conversationId, message),
      onFeedPatch: (patch) => this.agent.bridge.onFeedPatch(patch),
      onRespond: (_conversationId, requestId, response) =>
        this.agent.bridge.onRespond(requestId, response),
      onRewound: (conversationId, messageId) => {
        this.agent.bridge.onRewound(conversationId, messageId)
        this.agent.flush()
      },
      onChange: () => {
        this.agent.bridge.onChange()
        // Состояние меняется по многу раз в секунду, а факты нужны только тем, кто на линии.
        if (this.agent.onTheLine().size > 0) this.facts.refreshCheap()
        this.agent.flush()
      },
    })
    this.beat = setInterval(() => {
      this.agent.beat()
      // Список файлов стареет: агент мог создать новые (медленный круг ACC).
      this.facts.refreshFiles(this.delivery.watchedBy(this.agent.onTheLine()))
    }, BEAT_MS)
    this.beat.unref()
    this.agent.bridge.onChange()
    this.agent.start()
  }

  stop(): void {
    this.unwatch()
    this.scenarioFacts.stop()
    clearInterval(this.beat)

    if (this.inventoryTimer) clearTimeout(this.inventoryTimer)
    if (this.flushTimer) clearImmediate(this.flushTimer)

    this.agent.stop()
    this.delivery.clear()
  }

  /** Открыли или закрыли проект: список на телефоне устарел. */
  workspaceChanged(): void {
    this.scheduleInventory()
    this.facts.refreshGit()
  }

  /**
   * Слить очередь, как только текущая работа кончится. Ответ /btw через минуты, шаги поиска
   * модели, ветка, файлы, идущий прогон приходят сами, вне просьбы и вне перемены разговоров, -
   * без этого они ждали бы сердцебиения. Пачка за один такт уходит одним сливом.
   */
  private flushSoon() {
    this.flushTimer ??= setImmediate(() => {
      this.flushTimer = null
      this.agent.flush()
    })
  }

  /** Просьба спаренного устройства, уже открытая и проверенная по весу. */
  private handle(deviceId: string, payload: Payload) {
    const { agent, delivery, door, facts } = this
    const field = (name: string) => (typeof payload[name] === 'string' ? payload[name] : '')

    switch (payload['k']) {
      case 'subscribe': {
        const since = typeof payload['q'] === 'number' ? payload['q'] : 0

        if (!field('pj')) return

        facts.refreshCheap()
        facts.refreshGit()
        facts.refreshFiles(new Set([field('pj')]))

        return this.inOrder(deviceId, () =>
          delivery.subscribe(deviceId, { projectKey: field('pj'), wire: field('s'), since }),
        )
      }
      case 'inventory':
        // Обзор первого экрана (язык, цвет шкал, свои модели) - и тому, кто ещё ни на что не подписан.
        facts.refreshCheap()
        facts.refreshGit()

        return this.inOrder(deviceId, () => {
          agent.reply(deviceId, this.inventory())
          delivery.greet(deviceId)
        })
      case 'cmd':
        return this.inOrder(deviceId, () => door.command(deviceId, payload))
      case 'openProject':
        return this.inOrder(deviceId, () => door.openProject(deviceId, payload))
      case 'recentHistory':
        if (!agent.limits.allow(deviceId, 'recentHistory')) return

        return this.inOrder(deviceId, () => door.recentHistory(deviceId, payload))
    }
  }

  /**
   * Просьбы устройства - строго по очереди, как они пришли: «открой разговор» и следом
   * «смотри его» или первое сообщение в него, выполненные наперегонки, нашли бы
   * разговор, которого ещё нет, - и сообщение пропало бы без единого слова.
   */
  private inOrder(deviceId: string, work: () => Promise<void> | void) {
    const failed = (error: unknown) =>
      console.warn('[remote] просьба телефона не выполнилась:', error)
    const next = (this.chains.get(deviceId) ?? Promise.resolve())
      .then(work)
      .catch(failed)
      .then(() => this.agent.flush())

    this.chains.set(deviceId, next)
  }

  private inventory() {
    const { claude, workspace } = this.deps
    const state = claude.getState()
    const { projects, recentProjects } = workspace.getState()
    const { bridge } = this.agent

    return inventoryBody({
      projects,
      conversations: state.conversations,
      lane: (id) => ({ wire: bridge.wireOf(id), seq: bridge.lastSeq(id), seen: bridge.seenOf(id) }),
      recents: recentProjects,
      models: state.models,
      prefs: {
        model: state.prefs.newTabModel ?? '',
        effort: state.prefs.newTabEffort ?? '',
        mode: state.prefs.newTabMode ?? 'default',
      },
      customModels: state.prefs.customModels,
      now: Date.now(),
    })
  }

  /**
   * Сколько устройств смотрит каждый открытый проект - статистике (watched), только перемены:
   * сборщик сам отличает новый визит от переподключения того же.
   */
  private noteWatchers() {
    const counts = this.delivery.watchers()

    for (const { rootPath } of this.deps.workspace.getState().projects) {
      const count = counts.get(openProjectKey(rootPath)) ?? 0

      if ((this.watched.get(rootPath) ?? 0) === count) continue

      this.watched.set(rootPath, count)
      this.deps.claude.stats.collector.watching(rootPath, count)
    }
  }

  /** Список - каждому на линии: телефон, не смотрящий разговор, иначе не узнал бы, что тот заработал. */
  private scheduleInventory() {
    if (this.inventoryTimer) return

    this.inventoryTimer = setTimeout(() => {
      this.inventoryTimer = null

      const body = this.inventory()

      for (const deviceId of this.agent.onTheLine()) this.agent.reply(deviceId, body)
    }, INVENTORY_DEBOUNCE_MS)
  }

  /** Позвать спящие телефоны; смотрящий и так видит, что случилось. */
  private push(conversationId: string, reason: PushReason, target: string) {
    const meta = this.metaOf(conversationId)

    if (!meta) return

    const body = pushBody({
      reason,
      project: meta.projectPath.slice(meta.projectPath.lastIndexOf('/') + 1),
      target,
      agentId: this.deps.store.agentId(),
      sessionId: this.agent.bridge.wireOf(conversationId),
    })

    for (const device of this.deps.store.devices) {
      if (!this.agent.isAwake(device.id))
        this.agent.queue(device.id, Buffer.from(body, 'utf8'), FRAME_PUSH)
    }

    this.agent.flush()
  }

  /** Разговор по id - прямо из сервиса, без сборки всего состояния: зовётся на каждую строку потока. */
  private metaOf(conversationId: string): Conversation | null {
    try {
      return this.deps.claude.runtime(conversationId).meta
    } catch {
      return null
    }
  }

  private projectKeyOf(conversationId: string): string | null {
    const meta = this.metaOf(conversationId)
    const open = this.deps.workspace
      .getState()
      .projects.some((project) => project.rootPath === meta?.projectPath)

    return meta && open ? openProjectKey(meta.projectPath) : null
  }

  /** Путь проекта по ключу на проводе: только из тех, что IDE сама предложила. */
  private pathOf(key: string): string | null {
    const { projects, recentProjects } = this.deps.workspace.getState()

    return (
      projects.find((project) => openProjectKey(project.rootPath) === key)?.rootPath ??
      recentProjects.find((project) => recentProjectKey(project.rootPath) === key)?.rootPath ??
      null
    )
  }
}
