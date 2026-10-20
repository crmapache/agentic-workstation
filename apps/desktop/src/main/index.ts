import { join } from 'node:path'

import { app, shell, Notification, BrowserWindow } from 'electron'

import type { WorkspaceState } from '@shared/workspace'

import { applyAppProfile, PROFILE_DIR_ENV } from './app-profile'
import { installApplicationMenu } from './menu'
import { ClaudeService } from './claude/claude-service'
import type { StoredClaude } from './claude/claude-state'
import { broadcast } from './ipc/broadcast'
import { registerInvokeHandlers } from './ipc/handle'
import { createInvokeHandlers } from './ipc/register-handlers'
import { RemoteService } from './remote/remote-service'
import { SearchService } from './search/search-service'
import { JsonFile } from './storage/json-file'
import { UpdateService } from './updates/update-service'
import { UPDATE_FEED_URL, UPDATE_FEED_OVERRIDE_ENV } from './updates/update.constants'
import { createMainWindow } from './window/main-window'
import { openExternalWeb } from './window/open-external'
import { pickAndOpenProject } from './workspace/project-dialogs'
import { WorkspaceService } from './workspace/workspace-service'
import type { StoredAccounts } from './claude/accounts/account-store'
import { locateClaudeCli } from './claude/cli/cli-locator'
import { ProcessGroup } from './claude/cli/process-group'
import { claudeHome } from './claude/history/transcript-paths'
import { loadReleasedHeads } from './claude/scenario/released-heads'
import { ScenarioService } from './claude/scenario/scenario-service'
import { SearchDesk } from './claude/search/search-desk'
import { SEARCH_DIR_NAME } from './claude/search/search.constants'
import { StatsService } from './claude/stats/stats-service'
import { STATS_FILE } from './claude/stats/stats.constants'
import type { StoredRemote } from './remote/store/remote-state'
import { safeVault } from './remote/store/safe-vault'

/** В dev страницу отдаёт Vite (адрес передаёт electron-vite), в сборке - файл. */
const RENDERER_URL = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL']

const PROFILE_DIR = applyAppProfile()

// Порт отладки окна в dev: через него агент снимает скриншоты и кликает
// (scripts/cdp.mjs). В собранном приложении порт открывают флагом запуска.
const CDP_PORT = process.env['AMAZING_IDE_CDP_PORT']

if (!app.isPackaged && CDP_PORT) app.commandLine.appendSwitch('remote-debugging-port', CDP_PORT)

let mainWindow: BrowserWindow | null = null

const openMainWindow = () => {
  mainWindow = createMainWindow(RENDERER_URL)
  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

const bootstrap = async () => {
  // Удалённому доступу - что проекты открыли и закрыли: он поднимается позже, после разговоров.
  let onWorkspace = (): void => undefined
  const workspace = await WorkspaceService.load(
    new JsonFile<WorkspaceState>(join(app.getPath('userData'), 'workspace.json')),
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
    relaunchEnv: PROFILE_DIR ? `${PROFILE_DIR_ENV}=${PROFILE_DIR}` : '',
    onStatus: (status) => broadcast('updates:status', status),
    quit: () => app.quit(),
  })
  const search = new SearchService()
  // Книга статистики одна на машину (на userData): все проекты и окна считают в неё.
  const stats = await StatsService.load(join(app.getPath('userData'), STATS_FILE), {
    onChange: (revision) => broadcast('claudeStats:changed', revision),
    projectsDir: async () => join(await claudeHome(), 'projects'),
  })
  const claude = await ClaudeService.load(
    new JsonFile<StoredClaude>(join(app.getPath('userData'), 'claude.json')),
    {
      // Окну - рассылкой, удалённому доступу - через слушателей разговоров (claude-watchers.ts).
      onState: (state) => {
        broadcast('claude:state', state)
        claude.actions.watchers.changed()
      },
      onFeed: (patch) => {
        broadcast('claude:feed', patch)
        claude.actions.watchers.feed(patch)
      },
      onCall: (call) => broadcast('claude:call', call),
      openExternal: openExternalWeb,
      openPath: (path) => shell.openPath(path),
    },
    {
      file: new JsonFile<StoredAccounts>(join(app.getPath('userData'), 'claude-accounts.json')),
      dir: join(app.getPath('userData'), 'claude-accounts'),
    },
    stats,
  )
  // Вопрос сбоку (/btw): цепочка вкладки - окну событием, ответы приходят сами.
  claude.panel.aside.onChange = (view) => broadcast('claudePanel:aside', view)
  // Сценарии панели (main/claude/scenario): прогоны в userData, конец - системным уведомлением.
  await loadReleasedHeads(join(app.getPath('userData'), 'scenario-released.json'))
  const scenarios = new ScenarioService(claude, app.getPath('userData'), {
    onView: (projectPath, view) => broadcast('claudeScenarios:view', { projectPath, view }),
    onLive: (projectPath, runs) => broadcast('claudeScenarios:live', { projectPath, runs }),
    onRun: (projectPath, run) => broadcast('claudeScenarios:run', { projectPath, run }),
    notify: (title, body) => {
      if (Notification.isSupported()) new Notification({ title, body }).show()
    },
  })
  // Поиск по разговорам панели - своим модулем (main/claude/search): индекс по проекту,
  // первая сборка - через 20 секунд после открытия проекта, поиск модели - на аккаунте панели.
  const conversationSearch = new SearchDesk({
    dir: join(app.getPath('userData'), SEARCH_DIR_NAME),
    cli: async () => {
      const cli = await locateClaudeCli()

      return cli && { ...cli, env: claude.accounts.envFor(cli.env) }
    },
    // Разговоры прогонов сценариев - не разговоры человека: книжка проекта у сценариев.
    hidden: (rootPath) => scenarios.hiddenOf(rootPath),
    onStep: (step) => broadcast('claudeSearch:step', step),
  })
  const remote = await RemoteService.load({
    file: new JsonFile<StoredRemote>(join(app.getPath('userData'), 'remote.json')),
    vault: safeVault,
    claude,
    scenarios,
    // Телефону - тот же поиск по разговорам и тот же список файлов, что «Поиску везде».
    search: conversationSearch,
    listFiles: (rootPath) => search.listFiles(rootPath),
    workspace,
    onView: (view) => broadcast('remote:state', view),
  })
  const searchProjects = () => {
    const paths = workspace.getState().projects.map((project) => project.rootPath)

    conversationSearch.projectsChanged(paths)
    // Часы и очередь сценариев тикают у открытых проектов; брошенные прогоны закрываются.
    scenarios.projectsChanged(paths)
  }

  searchProjects()
  onWorkspace = () => {
    remote.workspaceChanged()
    searchProjects()
  }

  const services = {
    workspace,
    updates,
    search,
    claude,
    remote,
    conversationSearch,
    scenarios,
    getWindow: () => mainWindow,
  }

  // Процессы CLI и команды «!» - дети IDE: уходят вместе с ней, а не висят сиротами. Выход ждёт,
  // пока они закроются, - иначе таймер добивания умер бы вместе с главным процессом.
  let quitting: 'no' | 'waiting' | 'ready' = 'no'

  app.on('before-quit', (event) => {
    if (quitting === 'ready') return

    event.preventDefault()

    if (quitting === 'waiting') return

    quitting = 'waiting'
    conversationSearch.dispose()
    // Сначала прогоны: они пишутся остановленными (их можно подхватить), потом гасятся процессы.
    void scenarios
      .shutdown()
      .catch((error: unknown) => console.warn('[main] сценарии не дописались:', error))
      .then(() => Promise.all([claude.shutdown(), remote.shutdown()]))
      .finally(() => {
        quitting = 'ready'
        app.quit()
      })
  })
  // Последняя страховка: главный процесс уходит, не дождавшись (сбой, kill).
  process.on('exit', () => ProcessGroup.killAllNow())

  registerInvokeHandlers(createInvokeHandlers(services), RENDERER_URL)
  installApplicationMenu({ openProject: () => void pickAndOpenProject(services) })
  openMainWindow()
  updates.start()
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

  // На macOS приложение живёт без окон, пока его не закроют через Cmd+Q.
  app.on('window-all-closed', () => undefined)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openMainWindow()
  })

  app
    .whenReady()
    .then(bootstrap)
    .catch((error: unknown) => {
      console.error('[main] IDE не запустилась:', error)
      app.quit()
    })
}
