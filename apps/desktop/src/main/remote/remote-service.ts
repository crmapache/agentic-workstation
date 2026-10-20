import type { RemoteView } from '@shared/remote'
import { DEFAULT_RELAY_URL } from '@shared/remote'
import type { ProjectFileList } from '@shared/search'
import type { WorkspaceState } from '@shared/workspace'

import type { ClaudeService } from '../claude/claude-service'
import type { JsonFile } from '../storage/json-file'
import type { ScenarioService } from '../claude/scenario/scenario-service'
import type { SearchDesk } from '../claude/search/search-desk'
import { RemoteLine } from './remote-line'
import { openProjectKey } from './bridge/inventory'
import type { SocketLike } from './link/relay-link'
import type { StoredRemote } from './store/remote-state'
import { isSecureRelay } from './store/remote-state'
import type { Vault } from './store/remote-store'
import { RemoteStore } from './store/remote-store'
import { fingerprint, exportPublic } from './wire/crypto'

export type RemoteDeps = {
  file: JsonFile<StoredRemote>
  vault: Vault
  claude: ClaudeService
  /** Сценарии: телефону - полки, прогоны и очередь, как в ACC. */
  scenarios: ScenarioService
  /** Поиск по разговорам: телефону - тот же индекс и тот же поиск модели, что окну. */
  search: SearchDesk
  /** Файлы проекта для подсказки «@» на телефоне - список «Поиска везде». */
  listFiles: (rootPath: string) => Promise<ProjectFileList>
  workspace: {
    getState: () => WorkspaceState
    openRecentProject: (rootPath: string) => Promise<WorkspaceState>
  }
  onView: (view: RemoteView) => void
  /** Сокет до релея; по умолчанию - WebSocket из Node. Тест подставляет свой. */
  createSocket?: (url: string) => SocketLike
}

/**
 * Удалённый доступ IDE: телефон говорит с ней протоколом amazing-claude-code через
 * релей. Выключен, пока человек не включит, - канал пишет агенту с шеллом на этой
 * машине, и получать его установкой IDE никто не должен. Здесь - настройки, пара и
 * вид экрана; сама линия - RemoteLine, пока доступ включён.
 */
export class RemoteService {
  private line: RemoteLine | null = null
  private viewTimer: NodeJS.Timeout | null = null
  private offerTimer: NodeJS.Timeout | null = null

  private constructor(
    private readonly store: RemoteStore,
    private readonly deps: RemoteDeps,
  ) {}

  static async load(deps: RemoteDeps): Promise<RemoteService> {
    const service = new RemoteService(await RemoteStore.load(deps.file, deps.vault), deps)

    if (service.store.enabled) service.start()

    return service
  }

  view(): RemoteView {
    const { store } = this
    const agent = this.line?.agent
    const counts = this.line?.delivery.watchers() ?? new Map<string, number>()
    const projects = this.deps.workspace.getState().projects

    return {
      state: agent?.linkState ?? 'idle',
      enabled: store.enabled,
      relay: store.relay,
      defaultRelay: DEFAULT_RELAY_URL,
      // Адрес и ключ появляются, когда доступ впервые включили, - не от взгляда на экран.
      agentId: store.enabled || store.devices.length > 0 ? store.agentId() : '',
      fingerprint: store.enabled ? fingerprint(exportPublic(store.identity().publicKey)) : '',
      keysKept: store.keysKept,
      devices: store.devices,
      pairing: agent?.pairing.current() ?? null,
      pending: agent?.pendingPairing() ?? null,
      watchers: Object.fromEntries(
        projects.map((project) => [
          project.rootPath,
          counts.get(openProjectKey(project.rootPath)) ?? 0,
        ]),
      ),
    }
  }

  setEnabled(enabled: boolean): RemoteView {
    this.store.setEnabled(enabled)

    if (enabled) this.start()
    else this.stop()

    return this.view()
  }

  /**
   * Свой релей; пусто - публичный. Не wss:// (кроме localhost) - отказ: телефону
   * `crypto.subtle` дают только в защищённом контексте, и такой релей снял бы шифрование.
   */
  setRelay(url: string): { ok: boolean; view: RemoteView } {
    const trimmed = url.trim()

    if (trimmed && !isSecureRelay(trimmed)) return { ok: false, view: this.view() }

    this.store.setRelay(trimmed)

    // Линия звонит туда, куда ей сказали при старте: смена адреса - перезвон.
    if (this.line) {
      this.stop()
      this.start()
    }

    return { ok: true, view: this.view() }
  }

  /** Код пары - только при включённом доступе и только пока он на экране. */
  startPairing(): RemoteView {
    const offer = this.line?.agent.startPairing()

    if (offer) {
      if (this.offerTimer) clearTimeout(this.offerTimer)

      // Код истёк - экран должен сказать это сам, без нажатия.
      this.offerTimer = setTimeout(
        () => this.viewSoon(),
        Math.max(0, offer.expiresAt - Date.now()) + 100,
      )
      this.offerTimer.unref()
    }

    return this.view()
  }

  /** «Stop offering» и «Refuse» - одно: код и ждущее устройство забыты. */
  cancelPairing(): RemoteView {
    this.line?.agent.refusePairing()

    return this.view()
  }

  approvePairing(): RemoteView {
    this.line?.agent.approvePairing()

    return this.view()
  }

  /** Отозвать - и при выключенном доступе: секрет уходит, кадры перестают открываться. */
  revoke(deviceId: string): RemoteView {
    if (this.line) this.line.agent.revoke(deviceId)
    else this.store.revoke(deviceId)

    return this.view()
  }

  /** Открыли или закрыли проект: телефону - новый список, окну - новые счётчики. */
  workspaceChanged(): void {
    this.line?.workspaceChanged()
    this.viewSoon()
  }

  /** Выход из IDE: линия гасится, состояние дописывается. */
  async shutdown(): Promise<void> {
    this.stop()
    await this.store.flush()
  }

  private start() {
    const relayUrl = this.store.relay || DEFAULT_RELAY_URL

    if (this.line || !isSecureRelay(relayUrl)) return

    this.line = new RemoteLine({
      store: this.store,
      claude: this.deps.claude,
      scenarios: this.deps.scenarios,
      search: this.deps.search,
      listFiles: this.deps.listFiles,
      workspace: this.deps.workspace,
      createSocket:
        this.deps.createSocket ?? ((url) => new WebSocket(url) as unknown as SocketLike),
      relayUrl,
      onView: () => this.viewSoon(),
    })
    this.viewSoon()
  }

  private stop() {
    this.line?.stop()
    this.line = null
    this.viewSoon()
  }

  private viewSoon() {
    if (this.viewTimer) return

    this.viewTimer = setTimeout(() => {
      this.viewTimer = null
      this.deps.onView(this.view())
    }, 50)
  }
}
