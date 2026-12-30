import { isIdeOwnKind } from '@shared/connector-kinds'
import type { ConnectorInProject } from '@shared/connectors'
import { runsCommand } from '@shared/connectors'

import { launchCommand } from '../connector-command'
import type { SecretsOf, ConnectorSecrets } from '../connector-secrets'
import type { ConnectorSource } from '../connector-source'
import type { StoredConnector } from '../connector-store'
import { isRemoteKind, REMOTE_MCP_URL } from '../connectors.constants'
import type { GoogleClient } from '../oauth/google-oauth'
import type { AttachmentLink } from '../../attachments/attachment-desk'
import type { BrowserChecksLink } from '../../browser/browser-checks'
import type { BrowserHub } from '../../browser/browser-hub'
import type { BrowserLive } from '../../browser/browser-live'
import type { ProfileOpening } from '../../browser/chrome-profiles'
import type { LiveTalk } from '../../browser/live-talk'
import type { ComputerRuntime } from '../../computer/computer-runtime'
import type { InboxLink } from '../../inbox/inbox-agent'
import type { SecretsLink } from '../../secrets/secrets-link'
import type { WorkstationLink } from '../../workstation/workstation-link'
import { NativeSource } from './native-tools'
import { RemoteMcpSource } from './remote-mcp'
import { StdioMcpSource } from './stdio-mcp'
import { createBrowserSource } from './browser/browser-tools'
import { createComputerSource } from './computer/computer-tools'
import { CALENDAR_TOOLS } from './google/calendar-tools'
import { GMAIL_TOOLS } from './google/gmail-tools'
import { GoogleSession, GoogleApiError } from './google/google-session'
import { HttpSpecSource } from './http/http-source'
import { createNotificationsSource } from './notifications/notifications-tools'
import { createVaultSource } from './vault/vault-tools'
import { createWalkthroughSource } from './walkthrough/walkthrough-tools'
import { createWorkstationSource } from './workstation/workstation-tools'

export type SourceDeps = {
  googleClient: () => GoogleClient | null
  /** Окружение оболочки входа - для MCP-команд (PATH до npx, node, uvx). */
  shellEnv: () => Promise<Record<string, string>>
  version: string
  /** Связь с расширениями Chrome - для коннектора Browser (ADR 0040); в тестах - null. */
  browser: BrowserHub | null
  /** Чтение вкладок проверками заданий (ADR 0241): источник Browser ставит сюда своё. */
  browserChecks?: BrowserChecksLink | null | undefined
  /** Звонок с агентом: пока он идёт, вкладки агента ждут (ADR 0273). */
  browserTalk?: LiveTalk | undefined
  /** Живая картинка вкладки агента для окошка в чате (ADR 0310). */
  browserLive?: BrowserLive | undefined
  /** Мышь, клавиатура и экран мака - для коннектора Computer (ADR 0057); в тестах - null. */
  computer?: ComputerRuntime | null | undefined
  /** Уведомления IDE - для встроенного коннектора уведомлений (ADR 0069); в тестах нет. */
  inbox?: InboxLink | null | undefined
  /** Сама IDE - для встроенного коннектора Agentic Workstation (ADR 0090); в тестах нет. */
  workstation?: WorkstationLink | null | undefined
  /** Хранилище секретов (ADR 0168): Vault и ссылки на секреты в Browser и Computer; в тестах нет. */
  secrets?: SecretsLink | null | undefined
  /** Полка проверенных файлов (ADR 0302): замок проектов и проверка; в тестах нет. */
  attachments?: AttachmentLink | null | undefined
  /** Открыть окно браузера в закрытом профиле по имени (ADR 0053); в тестах нет. */
  openBrowserProfile?: ((name: string) => Promise<ProfileOpening>) | undefined
  /** Что человек сказал про этот коннектор в проекте (ADR 0053); ставит живой коннектор. */
  inProject?: ((projectPath: string) => ConnectorInProject | null) | undefined
  /** Виден ли коннектор в проекте (ADR 0029); ставит живой коннектор. Нет - во всех. */
  availableIn?: ((projectPath: string) => boolean) | undefined
  /** Включён ли коннектор; ставит живой коннектор. Нет - включён. */
  enabled?: (() => boolean) | undefined
}

/**
 * Ошибки Google, текст которых модели полезен: неверный запрос, нет доступа. Беда с клиентом
 * Google уходит выше - её показывает карточка коннектора.
 */
const GOOGLE_EXPLAINABLE = [GoogleApiError]

/**
 * Адрес MCP-сервера коннектора; у своих инструментов (Google) его нет. У своего MCP с ключом
 * в адресе полный адрес лежит в секретах, в реестре - без ключа.
 */
export const remoteUrlOf = (
  connector: StoredConnector,
  secrets: ConnectorSecrets,
): string | null => {
  if (isRemoteKind(connector.kind)) return REMOTE_MCP_URL[connector.kind]

  return connector.kind === 'mcp' ? (secrets.url ?? connector.url) : null
}

/** Удалённый MCP по адресу: готовые сервисы, свой MCP и запасной путь вида без своей настройки. */
const remoteSource = (
  connector: StoredConnector,
  secrets: SecretsOf,
  deps: SourceDeps,
): ConnectorSource =>
  new RemoteMcpSource({
    url: () => remoteUrlOf(connector, secrets.read()) ?? '',
    auth: connector.auth ?? 'oauth',
    transport: connector.transport ?? 'http',
    secrets,
    version: deps.version,
  })

/** Свои инструменты IDE без своей части (тесты, ранний старт): пустой источник. */
const ownOr = <T>(part: T | null | undefined, create: (part: T) => ConnectorSource) =>
  part ? create(part) : new NativeSource([], null, [])

/**
 * Источник инструментов коннектора по его типу. cwd - папка проекта процесса разговора:
 * команда без своей папки запускается в ней, как у Claude Code; null - в домашней. Каждый вид
 * назван явно: новый не соберётся, пока у него нет своей ветки.
 */
export const createSource = (
  connector: StoredConnector,
  secrets: SecretsOf,
  deps: SourceDeps,
  cwd: string | null = null,
): ConnectorSource => {
  switch (connector.kind) {
    case 'gmail':
    case 'calendar':
      return new NativeSource(
        connector.kind === 'gmail' ? GMAIL_TOOLS : CALENDAR_TOOLS,
        new GoogleSession(secrets, deps.googleClient),
        GOOGLE_EXPLAINABLE,
      )
    // Браузер для ИИ: свои инструменты поверх расширения, сессии - по процессам разговоров.
    case 'browser':
      return ownOr(deps.browser, (browser) =>
        createBrowserSource(
          browser,
          (path) => deps.inProject?.(path)?.browserProfile ?? null,
          deps.openBrowserProfile,
          deps.secrets ?? null,
          deps.browserChecks
            ? {
                link: deps.browserChecks,
                usable: (path) => (deps.enabled?.() ?? true) && (deps.availableIn?.(path) ?? true),
              }
            : null,
          { talk: deps.browserTalk, live: deps.browserLive },
          deps.attachments ?? null,
        ),
      )
    // Computer Use: один агент на машину, источник - инструменты поверх него.
    case 'computer':
      return ownOr(deps.computer, (computer) =>
        createComputerSource(
          computer.agent,
          () => computer.idle(),
          deps.secrets ?? null,
          deps.attachments ?? null,
        ),
      )
    // Показ Walkthrough (ADR 0134): метки и такт - поверх того же Computer Use.
    case 'walkthrough':
      return ownOr(deps.computer, (computer) =>
        createWalkthroughSource(
          {
            desk: computer.walkthrough,
            computer: computer.agent,
            dial: computer.dial,
          },
          deps.attachments ?? null,
        ),
      )
    // Уведомления IDE (ADR 0069): свои инструменты поверх ленты уведомлений.
    case 'notifications':
      return ownOr(deps.inbox, createNotificationsSource)
    // Сама IDE (ADR 0090): проекты, сценарии, задания и разговоры - её же сервисами.
    case 'workstation':
      return ownOr(deps.workstation, (workstation) =>
        createWorkstationSource(
          workstation,
          (path) => deps.availableIn?.(path) ?? true,
          deps.attachments ?? null,
        ),
      )
    // Хранилище секретов (ADR 0168): значения подставляет главный процесс, модели - только имена.
    case 'vault':
      return ownOr(deps.secrets, (link) => createVaultSource({ link, shellEnv: deps.shellEnv }))
    // Команда на этой машине; без строки запуска - запасной путь удалённого MCP (не ответит).
    case 'command':
    case 'playwright':
      return connector.command
        ? new StdioMcpSource({
            command: () => launchCommand(connector, secrets.read()),
            cwd,
            secrets,
            shellEnv: deps.shellEnv,
            version: deps.version,
          })
        : remoteSource(connector, secrets, deps)
    // Коннектор от ИИ - по описанию; без описания - запасной путь удалённого MCP.
    case 'http':
      return connector.spec
        ? new HttpSpecSource(connector.spec, () => {
            const { apiKey, basicUser = '' } = secrets.read()

            return connector.spec?.auth.type === 'none' || apiKey
              ? { secret: apiKey ?? '', username: basicUser }
              : null
          })
        : remoteSource(connector, secrets, deps)
    case 'notion':
    case 'slack':
    case 'atlassian':
    case 'todoist':
    case 'mcp':
      return remoteSource(connector, secrets, deps)
  }
}

/** Есть ли вход: токен Google, токен OAuth сервера, ключ - или вход не нужен вовсе. */
export const hasSignIn = (connector: StoredConnector, secrets: ConnectorSecrets): boolean => {
  if (connector.kind === 'gmail' || connector.kind === 'calendar') return Boolean(secrets.google)

  if (runsCommand(connector.kind) || isIdeOwnKind(connector.kind)) return true

  if (connector.kind === 'http')
    return connector.spec?.auth.type === 'none' || Boolean(secrets.apiKey)

  if (connector.auth === 'none') return true

  if (connector.auth === 'token') return Boolean(secrets.bearer)

  return Boolean(secrets.tokens)
}

/**
 * Входить в браузере надо готовым сервисам и своему MCP с OAuth; команде, Playwright, ИИ,
 * браузеру для ИИ, Computer Use, уведомлениям IDE и самой IDE - нет.
 */
export const signsInWithBrowser = (connector: StoredConnector): boolean => {
  if (runsCommand(connector.kind) || connector.kind === 'http' || isIdeOwnKind(connector.kind)) {
    return false
  }

  // Свой MCP и Todoist - по способу входа, остальные встроенные входят в браузере.
  return connector.auth === null || connector.auth === 'oauth'
}
