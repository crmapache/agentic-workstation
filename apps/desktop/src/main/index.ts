import { join } from 'node:path'

import { app } from 'electron'
import type { BrowserWindow } from 'electron'

import type { AgentPanelState } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import type { ConversationCall } from '@shared/panel-prefs'
import type { ProviderId } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'
import type { SoundPrefs } from '@shared/sounds'
import type { WorkspaceState } from '@shared/workspace'

import { HOST_NAMES } from '@agentic-workstation/browser-protocol/protocol'

import { isWindowAside, relaunchEnvOf, applyAppProfile } from './app-profile'
import { featureServices } from './feature-services'
import { startIdeFeatures } from './ide-features'
import { installApplicationMenu } from './menu'
import { IS_MAC, IS_WINDOWS, WINDOWS_APP_ID } from './platform'
import { attachGateway, connectorLinks, startProviderPanels } from './provider-panels'
import { declarePageScheme } from './artifacts/artifact-pages'
import { hostChannel } from './browser/browser-places'
import { startCliUpdates } from './cli-updates/cli-updates-setup'
import { startConnectors } from './connectors/connectors-setup'
import { startFavorites } from './favorites/favorites-setup'
import { startDiskWatch } from './fs/disk-watch-setup'
import { createFileOps } from './fs/file-ops-setup'
import { settleWrites } from './fs/text-write'
import { LocalHistory } from './history/local-history'
import { InboxLink } from './inbox/inbox-agent'
import { broadcast } from './ipc/broadcast'
import { registerInvokeHandlers } from './ipc/handle'
import { createInvokeHandlers } from './ipc/register-handlers'
import { ProcessGroup } from './process/process-group'
import { loginShellEnv } from './process/shell-env'
import { connectorChatsOf } from './providers/run-chats'
import { runProviders } from './providers/run-providers'
import { SearchService } from './search/search-service'
import { ServiceAiService } from './service-ai/service-ai-service'
import { connectSettings } from './settings-sync/settings-sync-setup'
import { startSharing } from './sharing/sharing-setup'
import { SoundsService } from './sounds/sounds-service'
import { JsonFile } from './storage/json-file'
import { createTerminalService } from './terminal/terminal-setup'
import { startTimeZoneWatch } from './time-zone/zone-watch'
import { UpdateService } from './updates/update-service'
import { UPDATE_FEED_URL, UPDATE_FEED_OVERRIDE_ENV } from './updates/update.constants'
import { saveEditorBeforeQuit } from './window/editor-save'
import { EDITOR_SAVE_TIMEOUT_MS } from './window/editor-save.constants'
import { createMainWindow } from './window/main-window'
import { ideWindows } from './window/overlay-windows'
import { hideConsoleWindows } from './windows/console-hide'
import { homeFolderPath } from './workspace/home-folder'
import { pickAndOpenProject } from './workspace/project-dialogs'
import { WorkspaceService } from './workspace/workspace-service'
import { watchAgentEdits } from './claude/changes/agent-edits-tap'
import { startConversationSearch } from './claude/search/search-setup'

/** В dev страницу отдаёт Vite (адрес передаёт electron-vite), в сборке - файл. */
const RENDERER_URL = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']

const PROFILE_DIR = applyAppProfile()

// Адрес страниц артефактов (ADR 0278) объявляется до готовности приложения - позже нельзя.
declarePageScheme()

// Порт отладки окна в dev: через него агент снимает скриншоты и кликает
// (scripts/cdp.mjs). В собранном приложении порт открывают флагом запуска.
const CDP_PORT = process.env['AGENTIC_WORKSTATION_CDP_PORT']

if (!app.isPackaged && CDP_PORT) app.commandLine.appendSwitch('remote-debugging-port', CDP_PORT)

let mainWindow: BrowserWindow | null = null
/** Окно закрыли или оно упало: звонок из панели без него не живёт (ADR 0104). */
let windowGone = (): void => undefined

/** Выход дошёл до конца (всё сохранено и погашено): окну можно закрываться. */
let quitDone = false

const openMainWindow = () => {
  mainWindow = createMainWindow(RENDERER_URL)
  mainWindow.on('closed', () => {
    mainWindow = null
    windowGone()
  })
  mainWindow.webContents.on('render-process-gone', () => windowGone())
  // На Windows крестик окна - это выход (ADR 0048). Закрой окно сразу, страница умерла бы до
  // сохранения редактора и вопроса о файлах в конфликте: закрытие идёт тем же выходом, что ⌘Q,
  // а окно закрывается, когда выход дошёл до конца. Выход отменили - окно остаётся.
  if (!IS_MAC) {
    mainWindow.on('close', (event) => {
      if (quitDone) return

      event.preventDefault()
      app.quit()
    })
  }
}

const bootstrap = async () => {
  // Раньше всех, кто считает сроки: смену пояса компьютера главный процесс сам не видит (ADR 0293).
  startTimeZoneWatch()

  // Поиску по разговорам - что проекты открыли и закрыли: он поднимается позже, после
  // разговоров.
  let onWorkspace = (): void => undefined
  // Статистике, Remote Control и локальной истории - состояние, заплатки лент и зов панелей
  // всех провайдеров: они поднимаются позже панелей.
  let observeState = (_provider: ProviderId, _state: AgentPanelState): void => undefined
  let observeFeed = (_patch: FeedPatch): void => undefined
  let observeCall = (_call: ConversationCall): void => undefined
  const workspace = await WorkspaceService.load(
    new JsonFile<WorkspaceState>(join(app.getPath('userData'), 'workspace.json')),
    homeFolderPath(PROFILE_DIR),
    (state) => {
      broadcast('workspace:changed', state)
      onWorkspace()
    },
  )
  const updates = new UpdateService({
    feedUrl: process.env[UPDATE_FEED_OVERRIDE_ENV] ?? UPDATE_FEED_URL,
    currentVersion: app.getVersion(),
    isPackaged: app.isPackaged,
    executablePath: app.getPath('exe'),
    downloadsDir: app.getPath('temp'),
    logPath: join(app.getPath('logs'), 'update.log'),
    relaunchEnv: relaunchEnvOf(PROFILE_DIR),
    relaunchInBackground: isWindowAside(),
    browserHostName: HOST_NAMES[hostChannel(app.isPackaged, PROFILE_DIR)],
    onStatus: (status) => broadcast('updates:status', status),
    quit: () => app.quit(),
  })
  const search = new SearchService()
  // Звуки IDE (ADR 0046): до сервиса разговоров - он зовёт ими с первой вкладки. Своего
  // файла ещё нет - звуки переезжают из настроек панели Claude Code (claude.json).
  const sounds = await SoundsService.load(
    new JsonFile<SoundPrefs>(join(app.getPath('userData'), 'sounds.json')),
    new JsonFile<unknown>(join(app.getPath('userData'), 'claude.json')),
    (prefs) => broadcast('sounds:changed', prefs),
  )
  // Кто делает служебную работу IDE (Settings → AI): до заданий и сценариев - они спрашивают его.
  const serviceAi = await ServiceAiService.open(app.getPath('userData'))
  const providerPanels = await startProviderPanels({
    userData: app.getPath('userData'),
    version: app.getVersion(),
    sounds,
    observers: {
      state: (provider, state) => observeState(provider, state),
      feed: (patch) => observeFeed(patch),
      call: (call) => observeCall(call),
    },
  })
  const { claude, openModels, registry: panels } = providerPanels
  // Новые версии CLI провайдеров (ADR 0251): проверка по расписанию, установщик - по кнопке.
  const cliUpdates = startCliUpdates(providerPanels, app.getPath('userData'))
  // Исполнители провайдеров без вкладки - один набор на IDE: сценарии, задания, коннектор от ИИ.
  const userData = app.getPath('userData')
  const runners = runProviders({
    ...providerPanels,
    dataDir: userData,
    service: () => serviceAi.value,
  })
  // Уведомления IDE поднимутся с заданиями, а коннектор уведомлений нужен шлюзу уже сейчас:
  // связь между ними ставится заранее (ADR 0069).
  const inboxLink = new InboxLink()
  // Коннекторы к приложениям держит IDE, а не провайдер (ADR 0028): шлюз - до первого
  // процесса разговора, его серверы процессы получают файлом --mcp-config.
  const connectors = await startConnectors({
    rendererUrl: RENDERER_URL,
    ...connectorLinks(providerPanels),
    getWindow: () => mainWindow,
    shellEnv: loginShellEnv,
    projectPaths: () => workspace.getState().projects.map((project) => project.rootPath),
    // Коннектор от ИИ собирает провайдер, выбранный при создании (ADR 0050).
    chats: connectorChatsOf(claude, runners, app.getPath('userData')),
    inbox: inboxLink,
  })

  attachGateway(providerPanels, connectors)

  // Общие аккаунты (ADR 0309): после шлюза - чужой аккаунт в работе сразу поднимает каталог.
  const sharing = await startSharing({ userData, panels: providerPanels, connectors })

  // Поиск по разговорам панели (main/claude/search): поднимается после разговоров.
  const { search: conversationSearch, projectsChanged: searchProjects } = startConversationSearch({
    userData: app.getPath('userData'),
    claude,
    workspace,
  })

  // Избранное проектов (ADR 0266): до истории и действий дерева - они говорят ему о переносах.
  const favorites = await startFavorites(userData, workspace)
  // Локальная история файлов (ADR 0045): события - из слежения за диском, записи IDE и ленты
  // агента; окну - у каких файлов история пополнилась.
  const history = await LocalHistory.open({
    dataDir: app.getPath('userData'),
    listFiles: (root) => search.listFiles(root),
    onChange: (root, paths, moves) => {
      for (const project of workspace.getState().projects) {
        if (project.rootPath === root)
          broadcast('history:changed', { projectId: project.id, paths })
      }

      if (moves.length > 0) void favorites.moved(root, moves)
    },
  })
  // Точные правки агентов из потоков CLI - «до» правки, если снимок истории опоздал.
  watchAgentEdits((edit) => history.agentEdited(edit))
  // Слежение за диском открытых проектов: дерево, редактор, статус git, история (fs/disk-watch-setup).
  const { gitStatus, outsideWatchers, watchProjects, ...diskWatch } = startDiskWatch({
    workspace,
    history,
  })

  // Терминалы под панелью Claude Code (ADR 0037): закрытый проект гасит свои (onWorkspace ниже).
  const terminals = createTerminalService(providerPanels.projectHarness.policies)

  // Сценарии (ADR 0039), статистика, Remote Control (ADR 0041), задания и уведомления (ADR 0069) -
  // возможности всей IDE поверх провайдеров.
  const features = await startIdeFeatures({
    ...providerPanels,
    runners,
    serviceAi,
    panels,
    workspace,
    search: conversationSearch,
    connectors,
    dataDir: app.getPath('userData'),
    version: app.getVersion(),
    getWindow: () => mainWindow,
    silent: () => sounds.prefs.muteAll,
    inboxLink,
    updates,
    gitStatus,
  })

  const settings = connectSettings(features.synced.settings, {
    ...features,
    serviceAi,
    sounds,
    panels,
    favorites,
    workspace,
  })

  observeState = (provider, state) => {
    features.observeState(provider, state)
    settings.panelChanged(provider, state)
  }
  observeFeed = (patch) => {
    history.agentFeed(patch)
    features.observeFeed(patch)
  }
  observeCall = features.observeCall
  windowGone = () => features.voice.service.endFrom('desktop')
  searchProjects()
  watchProjects()
  onWorkspace = () => {
    features.projectsChanged()
    settings.projectsChanged()
    searchProjects()
    watchProjects()
    terminals.keepProjects(workspace.getState().projects.map((project) => project.id))
  }

  const services = {
    ...featureServices(features),
    sharing,
    serviceAi,
    cliUpdates,
    workspace,
    updates,
    search,
    claude,
    panels,
    gitStatus,
    outsideWatchers,
    conversationSearch,
    connectors,
    terminals,
    openModels,
    history,
    favorites,
    files: createFileOps(search, history, favorites),
    sounds,
    getWindow: () => mainWindow,
  }

  // Процессы CLI, команды «!» и оболочки терминала - дети IDE: уходят вместе с ней, а не висят
  // сиротами. Выход ждёт, пока они закроются, - иначе таймер добивания умер бы вместе с главным
  // процессом.
  let quitting: 'no' | 'waiting' | 'ready' = 'no'

  // Сначала окно дописывает набранное в файлы: автосохранение ждёт паузы в наборе, а ⌘Q
  // её не ждёт. Остались файлы, которые сохранить нельзя (конфликт с диском), - выход
  // отменяется, окно спрашивает человека, и только потом гаснут CLI и записи.
  const quitWhenSaved = async () => {
    const unsaved = await saveEditorBeforeQuit(EDITOR_SAVE_TIMEOUT_MS)

    if (unsaved > 0) {
      quitting = 'no'
      mainWindow?.show()

      return
    }

    try {
      conversationSearch.dispose()
      diskWatch.dispose()
      // Прогоны сценариев - раньше процессов панели: их сессии пишутся остановленными.
      await features.shutdown()
      await Promise.allSettled([
        ...PROVIDER_IDS.map((id) => providerPanels.byProvider[id].panel.shutdown()),
        settleWrites(),
        terminals.shutdown(),
      ])
      // Связь с гостями и хозяевами - после разговоров: последние строки агентов ещё в пути.
      await sharing.shutdown()
      // История - после записей: возврат версии, идущий в эту секунду, ещё сверяется.
      await history.close()
      // Шлюз - после процессов разговоров: они ходят в него до последнего хода.
      await connectors.stop()
    } finally {
      // Что бы ни упало выше, IDE закрывается: иначе следующий ⌘Q гасился бы молча.
      quitting = 'ready'
      quitDone = true
      app.quit()
    }
  }

  app.on('before-quit', (event) => {
    if (quitting === 'ready') return

    event.preventDefault()

    if (quitting === 'waiting') return

    quitting = 'waiting'
    void quitWhenSaved()
  })
  // Последняя страховка: главный процесс уходит, не дождавшись (сбой, kill).
  process.on('exit', () => {
    ProcessGroup.killAllNow()
    terminals.killAllNow()
  })

  const menu = installApplicationMenu({ openProject: () => void pickAndOpenProject(services) })

  registerInvokeHandlers(createInvokeHandlers({ ...services, menu }), RENDERER_URL)
  openMainWindow()
  updates.start()
}

// На Windows - без окна консоли у каждого процесса, который IDE запускает (ADR 0048): раньше
// первого запуска, до bootstrap. И своё имя приложения - то же, что у ярлыка установщика.
if (IS_WINDOWS) {
  hideConsoleWindows()
  app.setAppUserModelId(WINDOWS_APP_ID)
}

// Второй экземпляр IDE не запускается, а поднимает окно первого: два процесса
// писали бы одно и то же состояние в userData наперегонки.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore()
    mainWindow?.focus()
  })

  // На маке приложение живёт без окон, пока его не закроют через ⌘Q; на Windows закрытое
  // окно - это выход, как у всех программ там.
  app.on('window-all-closed', () => {
    if (!IS_MAC) app.quit()
  })

  // Сертификат клиента IDE не нужен никому. Без отказа Electron сам предъявил бы первый
  // из связки ключей любому https-серверу, который его попросит, - например, сайту
  // картинки из чужого README.
  app.on('select-client-certificate', (event, _contents, _url, _list, callback) => {
    event.preventDefault()
    callback()
  })

  app.on('activate', () => {
    if (ideWindows().length === 0) openMainWindow()
  })

  app
    .whenReady()
    .then(bootstrap)
    .catch((error: unknown) => {
      console.error('[main] IDE не запустилась:', error)
      app.quit()
    })
}
