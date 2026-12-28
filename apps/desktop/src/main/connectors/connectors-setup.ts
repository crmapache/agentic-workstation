import { join } from 'node:path'

import { app } from 'electron'
import type { BrowserWindow } from 'electron'

import { AttachmentLink } from '../attachments/attachment-desk'
import { AttachmentGuard } from '../attachments/attachment-guard'
import { createBrowserRuntime } from '../browser/browser-setup'
import { ComputerRuntime } from '../computer/computer-runtime'
import type { InboxLink } from '../inbox/inbox-agent'
import { broadcast } from '../ipc/broadcast'
import { SecretsLink } from '../secrets/secrets-link'
import { ELECTRON_CIPHER } from '../storage/electron-cipher'
import { JsonFile } from '../storage/json-file'
import { Vault } from '../storage/vault'
import { openExternalWeb } from '../window/open-external'
import { WorkstationLink } from '../workstation/workstation-link'
import { pickGoogleClientFile } from './connector-dialogs'
import type { StoredConnectors } from './connector-store'
import { ConnectorsService } from './connectors-service'
import {
  VAULT_FILE,
  AI_JOBS_FILE,
  OUTSIDE_FILE,
  OUTSIDE_PORT,
  MCP_CONFIG_DIR,
  CONNECTORS_FILE,
  OUTSIDE_PORT_ENV,
} from './connectors.constants'
import type { OpenAiChat } from './ai/ai-chat'
import type { StoredAiJobs } from './ai/ai-jobs-file'
import type { StoredOutside } from './outside/outside-access'

/** Что коннекторам надо от провайдеров: перезапустить процессы или переподключить сервер. */
export type ProviderLinks = {
  serversChanged: (affects: (projectPath: string) => boolean) => void
  serverChanged: (serverName: string) => void
  getWindow: () => BrowserWindow | null
  /** Окружение оболочки входа - для MCP-команд (PATH до npx, node). */
  shellEnv: () => Promise<Record<string, string>>
  /** Открытые проекты: импорт предлагает и их MCP-серверы. */
  projectPaths: () => string[]
  /** Разговор с ИИ о новом коннекторе (ADR 0050). */
  chats: OpenAiChat
  /** Откуда грузить страницы IDE (в dev - Vite): капсула Computer - своя страница. */
  rendererUrl: string | undefined
  /** Уведомления IDE: они поднимутся позже коннекторов и встанут в эту связь (ADR 0069). */
  inbox: InboxLink
}

/** Порт входа снаружи: переменная - у копии окна агента и проверок, иначе свой у сборки и dev. */
const outsidePort = (): number => {
  const asked = Number(process.env[OUTSIDE_PORT_ENV])

  if (Number.isInteger(asked) && asked > 0 && asked < 65_536) return asked

  return app.isPackaged ? OUTSIDE_PORT.packaged : OUTSIDE_PORT.dev
}

/**
 * Коннекторы IDE (ADR 0028): реестр и хранилище в userData, шлюз поднят до первого
 * процесса провайдера. Окну - событием, провайдерам - через ProviderLinks: модуль
 * коннекторов о Claude Code не знает.
 */
export const startConnectors = async (links: ProviderLinks): Promise<ConnectorsService> => {
  const userData = app.getPath('userData')
  // Профили Chrome подключились или отключились - окну новое состояние; до загрузки сервиса
  // рассылать нечего.
  let service: ConnectorsService | null = null
  const announce = () => {
    if (service) broadcast('connectors:state', service.getState())
  }
  const browser = createBrowserRuntime(announce)
  // Разрешения macOS для Computer перечитываются при возврате в IDE - окну новое состояние.
  const computer = new ComputerRuntime(links.rendererUrl, announce)
  const connectors = await ConnectorsService.load(
    {
      // Права 600: ключей в реестре нет, но адреса, команды и почты - тоже не для чужих глаз.
      file: new JsonFile<StoredConnectors>(join(userData, CONNECTORS_FILE), { mode: 0o600 }),
      vault: await Vault.load(join(userData, VAULT_FILE), ELECTRON_CIPHER),
      mcpConfigDir: join(userData, MCP_CONFIG_DIR),
      shellEnv: links.shellEnv,
      projectPaths: links.projectPaths,
      chats: links.chats,
      aiJobsFile: new JsonFile<StoredAiJobs>(join(userData, AI_JOBS_FILE), { mode: 0o600 }),
      version: app.getVersion(),
      browser,
      computer,
      inbox: links.inbox,
      // Сама IDE (ADR 0090): сценарии, задания и панели поднимутся позже и встанут в эту связь.
      workstation: new WorkstationLink(),
      // Хранилище секретов (ADR 0168) поднимется вместе с трекером и встанет в эту связь.
      secrets: new SecretsLink(),
      // Замок проектов (ADR 0302) известен до первого вызова, проверка поднимется с возможностями IDE.
      attachments: new AttachmentLink(await AttachmentGuard.open(userData)),
      outsideFile: new JsonFile<StoredOutside>(join(userData, OUTSIDE_FILE)),
      outsidePort: outsidePort(),
    },
    {
      onState: (state) => broadcast('connectors:state', state),
      onAiJobFeed: (jobId, patch) => broadcast('connectors:aiJobPatch', { jobId, patch }),
      onAiJobAdded: (jobId, connectorId) =>
        broadcast('connectors:aiJobAdded', { jobId, connectorId }),
      onServersChanged: links.serversChanged,
      onServerChanged: links.serverChanged,
      openExternal: openExternalWeb,
      pickGoogleClientFile: () => pickGoogleClientFile(links.getWindow()),
    },
  )

  service = connectors
  await connectors.start()

  return connectors
}
