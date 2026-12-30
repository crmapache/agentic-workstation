import { hostname } from 'node:os'
import { join } from 'node:path'

import { app } from 'electron'

import type { CalendarRuntime } from '../calendar/calendar-setup'
import type { ClaudeService } from '../claude/claude-service'
import type { ConnectorsService } from '../connectors/connectors-service'
import type { InboxService } from '../inbox/inbox-service'
import { broadcast } from '../ipc/broadcast'
import type { LiveRuntime } from '../live-view/live-setup'
import { shrinkPicture as shrinkLivePicture } from '../live-view/shrink-picture'
import type { ScenarioService } from '../scenarios/scenario-service'
import { JsonFile } from '../storage/json-file'
import type { TrackerRuntime } from '../tracker/tracker-setup'
import type { WorkspaceService } from '../workspace/workspace-service'
import { shrinkPicture } from '../agents/images/shrink-picture'
import type { PanelRegistry } from '../agents/panel/panel-registry'
import type { SearchDesk } from '../claude/search/search-desk'
import { panelsPort } from './panel-ports'
import { relayUrlFor } from './relay-url'
import { RemoteService } from './remote-service'
import { REMOTE_FILE } from './remote.constants'
import type {
  InboxPort,
  TasksPort,
  VoicePort,
  SearchPort,
  AccountsPort,
  InboxSources,
  PlanningPort,
  ScenariosPort,
  WorkspacePort,
  ConnectorsPort,
  PlanningSources,
} from './bridge/bridge-ports'
import type { DeskPort } from './bridge/desk-ports'
import type { StoredRemote } from './store/remote-state'
import { safeVault } from './store/safe-vault'

/** Аккаунты Claude для моста - те же действия, что у каналов accounts:* окна. */
export const accountsPort = (claude: ClaudeService): AccountsPort => ({
  state: () => claude.getState().accounts,
  modelLimits: () => claude.getState().prefs.modelLimits,
  refreshUsage: (accountIds) => claude.usage.refresh(accountIds),
  refreshStatus: () => claude.refreshAccounts(),
  use: (accountId) => claude.selectAccount(accountId),
  rename: (accountId, alias) => claude.accounts.rename(accountId, alias),
  forget: (accountId) => claude.accounts.forget(accountId),
  logout: () => claude.panel.logout(),
})

/**
 * Календарь и трекер для телефона (ADR 0232): те же действия, что у каналов calendar:viewed,
 * calendar:sync и доски окна, но доска без заведения - телефон смотрит все проекты машины. Лог
 * карточки - как у окна (ADR 0236), картинки - миниатюрами уже лежащих здесь файлов.
 */
export const planningSources = (
  tracker: Pick<TrackerRuntime, 'tracker' | 'files' | 'runs'>,
  calendar: Pick<CalendarRuntime, 'service' | 'sync' | 'revision' | 'googleCalendars' | 'signIns'>,
  connectors: Pick<ConnectorsService, 'getState'>,
): PlanningSources => ({
  calendar: {
    state: () => calendar.service.state(),
    meetingsIn: (from, to) => calendar.service.meetingsIn(from, to),
    clockFormat: () => calendar.service.clockFormat,
    viewed: () => calendar.sync.viewed(),
    sync: () => calendar.sync.sync(null, true),
    revision: () => calendar.revision(),
    markOverlap: (key, seen) => calendar.service.markOverlap(key, seen),
    // Как calendar:saveSource окна: новый или другой календарь читается сразу, и ИИ тоже.
    save: async (draft) => {
      const { outcome, changed } = await calendar.service.save(draft)

      if (outcome.ok && changed) calendar.sync.sync(outcome.id, true)

      return outcome
    },
    patch: (id, patch) => calendar.service.patch(id, patch),
    remove: (id) => {
      calendar.sync.cancel(id)

      return calendar.service.remove(id)
    },
    syncOne: (id) => calendar.sync.sync(id, true),
    googleCalendars: (connectorId) => calendar.googleCalendars(connectorId),
    signIns: () => calendar.signIns(),
    browserProfiles: () => {
      const { browser } = connectors.getState()

      return [
        ...new Set([
          ...browser.profiles.map((profile) => profile.chromeProfile ?? profile.name),
          ...browser.chromeProfiles
            .filter((profile) => profile.hasExtension)
            .map((profile) => profile.name),
        ]),
      ]
    },
  },
  tracker: {
    boardIfAny: (place) => tracker.tracker.boardIfAny(place),
    comments: (place, cardId) => tracker.tracker.comments(place, cardId),
    thumbnail: (place, fileId) => tracker.files.thumbnail(place, fileId),
    revision: () => tracker.tracker.revision,
    apply: (place, op) => tracker.tracker.apply(place, op),
    send: (place, request) => tracker.runs.send(place, request),
  },
})

/**
 * Уведомления IDE для телефона (ADR 0245): те же методы InboxService, что у каналов inbox:* окна.
 * Карточку кнопки open ищут карточки ленты (InboxCards.find) - по проектам её пространства, без
 * заведения доски; окно карточки на Mac при этом не открывается.
 */
export const inboxSources = (
  inbox: Pick<
    InboxService,
    | 'all'
    | 'act'
    | 'dismiss'
    | 'markRead'
    | 'rate'
    | 'cards'
    | 'remind'
    | 'clearDone'
    | 'tidy'
    | 'putBack'
  >,
): InboxSources => ({
  items: () => inbox.all(),
  act: (request) => inbox.act(request),
  dismiss: (itemIds) => inbox.dismiss(itemIds),
  markRead: (itemIds) => inbox.markRead(itemIds),
  rate: (itemId, rating) => inbox.rate(itemId, rating),
  remind: (request) => inbox.remind(request),
  clearDone: () => inbox.clearDone(),
  tidy: {
    view: () => inbox.tidy?.view() ?? null,
    start: () => inbox.tidy?.start(),
    drop: () => inbox.tidy?.drop(),
    undo: () => inbox.tidy?.undo(),
    putBack: (itemId) => inbox.putBack([itemId], true),
  },
  cardOf: async (reference, projectPath) => {
    const card = await inbox.cards?.find(reference, projectPath)

    return card ? { projectPath: card.projectPath, cardId: card.cardId } : null
  },
})

/** Поиск по разговорам: набранный - по всему проекту, без переключателей поля окна. */
export const searchPort = (search: SearchDesk): SearchPort => ({
  find: (projectPath, query) =>
    search.find(projectPath, {
      sessionId: null,
      scope: 'project',
      query,
      matchCase: false,
      wholeWords: false,
    }),
  ask: (projectPath, runId, query) => search.ask(projectPath, runId, query),
  cancel: (runId) => search.cancel(runId),
})

/** Коннекторы IDE: список и переподключение (connectors:get, connectors:refresh). */
export const connectorsPort = (connectors: ConnectorsService): ConnectorsPort => ({
  list: () => connectors.getState().connectors,
  reconnect: (connectorId) => connectors.refresh(connectorId),
})

export const workspacePort = (workspace: WorkspaceService): WorkspacePort => ({
  getState: () => workspace.getState(),
  openRecent: (rootPath) => workspace.openRecentProject(rootPath),
})

/** Сценарии для моста - методы ScenarioService, как у каналов окна (scenarios-handlers.ts). */
export const scenariosPort = (scenarios: ScenarioService): ScenariosPort => ({
  queuesView: () => scenarios.queuesView(),
  start: (request) => scenarios.start(request),
  act: (queueId, action) => scenarios.act(queueId, action),
  run: (projectPath, runId) => scenarios.run(projectPath, runId),
  control: (projectPath, runId, action, seen) =>
    scenarios.control(projectPath, runId, action, seen),
  answer: (projectPath, runId, allow, text, asked) =>
    scenarios.answer(projectPath, runId, allow, text, asked),
  tell: (projectPath, runId, text, images) => scenarios.tell(projectPath, runId, text, images),
  carryOn: (runId) => scenarios.carryOn(runId),
  shelves: (projectPath) => scenarios.shelves.view(projectPath),
  fetch: (projectPath, id, scope) => scenarios.shelves.fetch(projectPath, id, scope),
  duplicate: (projectPath, id, scope) => scenarios.shelves.duplicate(projectPath, id, scope),
  delete: (projectPath, id, scope) => scenarios.shelves.delete(projectPath, id, scope),
  draft: (projectPath, draftId, description, scope) =>
    scenarios.shelves.draft(projectPath, draftId, description, scope),
  cancelDraft: (draftId) => scenarios.shelves.cancelDraft(draftId),
  save: (projectPath, scenario, scope) => scenarios.shelves.save(projectPath, scenario, scope),
  log: (projectPath, runId, key, earlier) => scenarios.log(projectPath, runId, key, earlier),
  starRun: (projectPath, runId, starred) => scenarios.shelves.starRun(projectPath, runId, starred),
  deleteRun: (projectPath, runId) => scenarios.shelves.deleteRun(projectPath, runId),
  schedule: (projectPath, hour) => scenarios.schedule(projectPath, hour),
  unschedule: (projectPath, scheduleId) => scenarios.unschedule(projectPath, scheduleId),
})

export type RemoteSetup = {
  claude: ClaudeService
  /** Панели всех провайдеров: телефон видит разговоры каждой (ADR 0083). */
  panels: PanelRegistry
  scenarios: ScenarioService
  /**
   * Прогоны заданий. Задания поднимаются после Remote Control (им нужна статистика), поэтому
   * порт - позже заполняемая ручка, как taps сценариев.
   */
  tasks: TasksPort
  workspace: WorkspaceService
  search: SearchDesk
  connectors: ConnectorsService
  dataDir: string
  version: string
  /** Голосовой режим (ADR 0104): звонок с телефона. */
  voice?: VoicePort | undefined
  /**
   * Календарь и трекер (ADR 0232). Они поднимаются после Remote Control - ручка, которую
   * проводка заполняет позже, как прогоны заданий.
   */
  /** Живая картинка работы ИИ и её записи (ADR 0310, 0311). */
  live: Pick<LiveRuntime, 'desk' | 'recordings'>
  planning: PlanningPort
  /** Уведомления IDE (ADR 0245): лента поднимается с заданиями, после Remote Control, - ручка. */
  inbox: InboxPort
  /** Задания, хранилище, git и Computer Use (ADR 0259-0261): тоже позже - ручка. */
  desk: DeskPort
}

/**
 * Кадр живой картинки телефону (ADR 0310). Экран телефона втрое плотнее своих 390 точек, но на такой
 * картинке разница уже не видна, а легче кадр - чаще картинка на мобильной сети.
 */
const PHONE_PICTURE = { width: 900, quality: 45, lightBytes: 70 * 1024 }

/**
 * Remote Control IDE (ADR 0041): сервис, его порты к разговорам и сценариям и связь с окном.
 * Адрес релея - свой домен владельца; переменная окружения - только у несобранной IDE.
 */
export const startRemote = (setup: RemoteSetup): Promise<RemoteService> => {
  const machine = {
    label: `Agentic Workstation on ${hostname().split('.')[0] ?? 'Mac'}`,
    ideVersion: setup.version,
  }

  return RemoteService.load({
    file: new JsonFile<StoredRemote>(join(setup.dataDir, REMOTE_FILE), { mode: 0o600 }),
    vault: safeVault,
    ports: {
      panels: panelsPort(setup.claude, setup.panels),
      scenarios: scenariosPort(setup.scenarios),
      tasks: setup.tasks,
      workspace: workspacePort(setup.workspace),
      pictures: { shrink: shrinkPicture },
      search: searchPort(setup.search),
      accounts: accountsPort(setup.claude),
      connectors: connectorsPort(setup.connectors),
      voice: setup.voice,
      planning: setup.planning,
      inbox: setup.inbox,
      desk: setup.desk,
      live: {
        desk: setup.live.desk,
        recordings: setup.live.recordings,
        shrink: (jpeg) => shrinkLivePicture(jpeg, PHONE_PICTURE),
      },
    },
    relayUrl: relayUrlFor(process.env, app.isPackaged),
    machine: () => machine,
    onView: (view) => broadcast('remote:state', view),
  })
}
