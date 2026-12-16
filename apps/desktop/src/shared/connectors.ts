/**
 * Коннекторы к приложениям (ADR 0028): их держит IDE, а не провайдер. Каждый коннектор -
 * отдельный MCP-сервер на локальном шлюзе IDE со своим именем и своим входом, поэтому
 * двух почт или двух Notion может быть сколько угодно, и смена аккаунта Claude их не
 * касается.
 */

/**
 * Куда браузер возвращается после входа (порт записан в ~/.claude/ports.md). Его вписывают
 * в настройки своего Slack app, Notion сверяет его строго - менять нельзя.
 */
export const CONNECTOR_REDIRECT_URL = 'http://localhost:5319/callback'

import type { ConnectorAvailability } from './connector-availability'
import type { AiJob, HttpConnectorSpec } from './connector-spec'
import type { ComputerState } from './computer'

/**
 * Тип коннектора. atlassian - Jira и Confluence в облаке Atlassian, todoist - Todoist по
 * личному токену, оба через официальные MCP (ADR 0036); playwright - браузер Playwright MCP
 * на этой машине (ADR 0035); browser - Chrome человека через расширение IDE (ADR 0040); computer -
 * мак человека настоящими мышью и клавиатурой по снимкам экрана (ADR 0057); walkthrough - голосовой
 * показ на экране поверх Computer Use и Browser (ADR 0134); notifications -
 * уведомления и напоминания IDE самому человеку (ADR 0069, встроенный); workstation - сама IDE:
 * проекты, сценарии и очереди, задания, разговоры панелей (ADR 0090, встроенный); mcp - любой
 * MCP-сервер по адресу (Linear, Sentry, свой); command - MCP-сервер командой на этой машине
 * (npx, node); http - описанный ИИ по документации сервиса (ADR 0029).
 */
export const CONNECTOR_KINDS = [
  'gmail',
  'calendar',
  'notion',
  'slack',
  'atlassian',
  'todoist',
  'playwright',
  'browser',
  'computer',
  'walkthrough',
  'notifications',
  'workstation',
  'vault',
  'mcp',
  'command',
  'http',
] as const

/** Вид коннектора - из списка выше; признаки каждого вида - в connector-kinds.ts. */
export type ConnectorKind = (typeof CONNECTOR_KINDS)[number]

/** Имя сервера уведомлений IDE: тип в начале, как у всех (ADR 0028). */
export const NOTIFICATIONS_SERVER_NAME = 'notifications'

/**
 * Имя сервера самой IDE (ADR 0090). Не `ide`: так Claude Code зовёт свой сервер связи с
 * редакторами, и в терминале человека два сервера с одним именем спорили бы.
 */
export const WORKSTATION_SERVER_NAME = 'workstation'

/** Имя сервера хранилища секретов (ADR 0168): ИИ подставляет из него значения ссылками. */
export const VAULT_SERVER_NAME = 'vault'

/**
 * Работает командой на этой машине: своя MCP-команда и Playwright. Своя копия на каждый
 * процесс разговора, входа нет (ADR 0029).
 */
export const runsCommand = (kind: ConnectorKind): boolean =>
  kind === 'command' || kind === 'playwright'

/**
 * Профиль браузера Playwright: чистый на каждый запуск (isolated) или сохранённый в папке -
 * входы на сайтах живут между разговорами.
 */
export type PlaywrightProfile = 'isolated' | 'saved'

export const PLAYWRIGHT_PROFILES: readonly PlaywrightProfile[] = ['isolated', 'saved']

/**
 * Свои типы: MCP-сервер по адресу, командой и описанный ИИ. У каждого такого коннектора есть
 * свой тип (CustomType) - имя с заглавной и то, чем он работает; остальные типы встроены.
 */
export type CustomKind = Extract<ConnectorKind, 'mcp' | 'command' | 'http'>

export const CUSTOM_KINDS: readonly CustomKind[] = ['mcp', 'command', 'http']

export const isCustomKind = (kind: ConnectorKind): kind is CustomKind =>
  kind === 'mcp' || kind === 'command' || kind === 'http'

/** Протокол своего MCP по адресу: Streamable HTTP или прежний SSE. */
export type McpTransport = 'http' | 'sse'

export const MCP_TRANSPORTS: readonly McpTransport[] = ['http', 'sse']

/** Как свой MCP-сервер пускает к себе: вход в браузере, ключ в заголовке или без входа. */
export type McpAuth = 'oauth' | 'token' | 'none'

export const MCP_AUTHS: readonly McpAuth[] = ['oauth', 'token', 'none']

/**
 * Ступень доступа инструмента. outbound - то, что увидят другие люди (письмо, сообщение,
 * ответ на приглашение, комментарий): по умолчанию выключено, включает только человек.
 */
export type ToolAccess = 'read' | 'write' | 'outbound'

export type ConnectorTool = {
  name: string
  description: string
  access: ToolAccess
  enabled: boolean
}

/**
 * connected - вход есть, инструменты отданы; signed-out - входа нет или он истёк;
 * signing-in - открыт браузер, ждём возврата; failed - сервис не ответил (причина в
 * failure); disabled - человек выключил коннектор.
 */
export type ConnectorStatus = 'connected' | 'signed-out' | 'signing-in' | 'failed' | 'disabled'

/** Почему не вышло, кодом: текст - в i18n окна. */
export type ConnectorFailure =
  | 'sign-in-failed'
  | 'sign-in-timeout'
  | 'sign-in-denied'
  | 'callback-busy'
  | 'unreachable'
  | 'vault-unavailable'
  | 'google-app-missing'
  | 'google-app-rejected'
  | 'google-api-disabled'
  | 'google-scope-missing'
  /** Slack-приложению коннектора не включили Model Context Protocol (Agents & AI Apps). */
  | 'slack-mcp-off'

/**
 * Потолок описания коннектора: пара абзацев о том, что это и зачем. Модель читает его при
 * каждом подключении к серверу, длинный текст стоил бы ей контекста в каждом разговоре.
 */
export const CONNECTOR_DESCRIPTION_MAX = 1000

/** Потолок инструкций коннектора в проекте - по той же причине, что у описания. */
export const CONNECTOR_INSTRUCTIONS_MAX = 2000

/** Потолок имени профиля Chrome проекта: имя профиля в Chrome - пара слов. */
export const BROWSER_PROFILE_NAME_MAX = 80

/**
 * Что человек сказал про коннектор в одном проекте (ADR 0053): инструкции модели - куда ходить,
 * что и как он предпочитает - и у Browser профиль Chrome проекта. Модель получает их в
 * пояснении сервера только в разговорах этого проекта.
 */
export type ConnectorInProject = {
  instructions: string
  /** Профиль Chrome по умолчанию в проекте - имя, как его видит человек; null - не выбран. */
  browserProfile: string | null
}

export type Connector = {
  id: string
  kind: ConnectorKind
  /**
   * Свой тип (ADR 0034): чем работает и как называется. У встроенных (Gmail, Notion) - null,
   * их имя - имя типа на языке окна.
   */
  typeId: string | null
  /** Имя своего типа с заглавной: Playwright, Chatkepr. У встроенных - null. */
  name: string | null
  /**
   * Подпись подключения среди других того же типа: Work, Main, 1. У своего типа, который
   * подключают один раз, - пусто.
   */
  label: string
  /**
   * Что это за коннектор, словами человека - для него самого и для модели: она получает
   * описание вместе с сервером. Пусто - не задано.
   */
  description: string
  /**
   * Свои алиасы человека (ADR 0152): короткие имена коннектора в чате, модель получает их вместе
   * с сервером. Зашитые (CU, BU, AW) - не здесь, а в `BUILT_IN_ALIASES` по виду.
   */
  aliases: string[]
  /** Имя сервера у провайдера: тип и подпись (gmail-work). Модель видит инструменты под ним. */
  serverName: string
  /** Чей вход: почта Google, рабочее пространство Slack или Notion. Не знаем - null. */
  account: string | null
  /** Адрес сервера - только у mcp (без строки запроса) и http (базовый адрес сервиса). */
  url: string | null
  /** Команда сервера - только у command, ключи в аргументах замаскированы. */
  command: string | null
  /** Сервис коннектора, описанного ИИ (Todoist); у остальных - null. */
  service: string | null
  /** Вход своего MCP; у остальных типов - null. */
  auth: McpAuth | null
  /** Входит по ключу, который можно заменить (свой MCP с ключом, коннектор от ИИ). */
  takesToken: boolean
  enabled: boolean
  /** Входит через браузер (OAuth); свой MCP с ключом или без входа - нет. */
  signsIn: boolean
  /** Вход есть - даже если коннектор выключен: кнопка «выйти» видна и тогда. */
  signedIn: boolean
  status: ConnectorStatus
  failure: ConnectorFailure | null
  /** Что сказал сам сервис о сбое (его слова, по-английски); не сказал - null. */
  failureDetail: string | null
  /** Страница настроек сервиса, где сбой чинится (у Slack - включить MCP); нет - null. */
  failureUrl: string | null
  /** Инструменты, как их отдал сервис в последний раз, с выключенными. */
  tools: ConnectorTool[]
  /** В каких проектах коннектор виден провайдеру. */
  availability: ConnectorAvailability
  /** Инструкции и настройки по проектам - по пути проекта; проекта нет - ничего не сказано. */
  inProjects: Record<string, ConnectorInProject>
}

/** Чем подключение своего типа входит - какие поля нужны форме нового подключения. */
export type TypeSignIn = 'browser' | 'token' | 'key' | 'basic' | 'none'

/**
 * Свой тип коннектора (ADR 0034): имя с заглавной и то, чем он работает. Подключать
 * несколько раз (multiple) - тип стоит в каталоге рядом с Gmail, помечен своим и удаляется
 * оттуда вместе с подключениями. Один раз - живёт, пока живёт его подключение.
 */
export type CustomType = {
  id: string
  kind: CustomKind
  name: string
  multiple: boolean
  /** Чем работает - для плитки каталога: команда (ключи замаскированы), хост адреса, сервис. */
  detail: string
  signIn: TypeSignIn
}

/** Свой клиент OAuth Google владельца: один на все Gmail и Calendar. */
export type GoogleAppState = {
  configured: boolean
  /** Конец идентификатора клиента - узнать свой. Сам он не секрет, секрет - его ключ. */
  clientHint: string | null
}

/** Подключённый профиль Chrome с расширением IDE (ADR 0040). */
export type BrowserProfileView = {
  key: string
  /** Имя для ИИ: данное в окне расширения, иначе профиль Chrome, иначе браузер. */
  name: string
  /** Профиль Chrome, в котором стоит копия расширения (ADR 0052); не нашли - null. */
  chromeProfile: string | null
  browser: string
  version: string
}

/**
 * Почему мост в Chrome не готов: не установился (папки, манифесты), сборки расширения нет
 * рядом с IDE, сокет для расширения не открылся, путь сокета длиннее предела macOS и в
 * домашней, и во временной папке.
 */
export type BrowserSetupFailure =
  'install-failed' | 'extension-missing' | 'socket-failed' | 'socket-path'

/**
 * Браузер, в котором работает расширение IDE (ADR 0180): quiet - запущен с ключом, при котором
 * Chrome не показывает плашку «started debugging this browser».
 */
export type DebugBarBrowser = { pid: number; name: string; quiet: boolean }

/**
 * Перезапуск браузера без плашки. closing - IDE попросила его выйти; waiting - он всё ещё
 * открыт: страница спрашивает «Покинуть сайт?», или (manual) выйти должен человек сам - на
 * Windows всегда, на маке, если этот процесс уже просили выйти; opening - браузер вышел, IDE
 * запускает его снова.
 */
export type DebugBarRestart = {
  pid: number
  name: string
  step: 'closing' | 'waiting' | 'opening'
  manual: boolean
}

/**
 * Перезапуск не удался: браузер не закрылся за отведённое время, не запустился снова, его уже нет
 * (закрыли до нажатия) или его уже перезапускает другая IDE (dev и установленная видят один Chrome).
 */
export type DebugBarFailure = {
  name: string
  reason: 'not-closed' | 'not-opened' | 'gone' | 'elsewhere'
}

export type DebugBarState = {
  browsers: DebugBarBrowser[]
  restart: DebugBarRestart | null
  failure: DebugBarFailure | null
}

/**
 * Браузер для ИИ: установлен ли мост (native host в Chrome и копия расширения), папка, из
 * которой человек ставит расширение, и профили Chrome, которые сейчас на связи.
 */
export type BrowserState = {
  installed: boolean
  extensionDir: string | null
  profiles: BrowserProfileView[]
  failure: BrowserSetupFailure | null
  /**
   * Имена профилей Chrome не прочитать: macOS не пускает IDE в данные Chrome без «Полного
   * доступа к диску» (ADR 0052). Окно говорит, что дать, и открывает эту настройку.
   */
  namesDenied: boolean
  /**
   * Все профили браузеров человека и стоит ли в каждом расширение - для выбора профиля проекта
   * (ADR 0053). Без «Полного доступа к диску» пусто: выбор - из подключённых.
   */
  chromeProfiles: { name: string; hasExtension: boolean }[]
  /** Плашка отладчика Chrome в браузерах с расширением и её перезапуск без неё (ADR 0180). */
  debugBar: DebugBarState
}

/** Имя сервера браузера для ИИ: тип в начале - правило коннекторов (ADR 0028). */
export const BROWSER_SERVER_NAME = 'browser-chrome'

/** Адрес страницы расширений Chrome: открыть её или скопировать, если Chrome не открылся. */
export const CHROME_EXTENSIONS_URL = 'chrome://extensions'

/**
 * Задача ИИ «поставь расширение Browser Use руками Computer Use» (ADR 0216): человек нажал
 * кнопку в окне коннектора и смотрит, как ИИ работает на его экране. Текст - модели, не
 * интерфейсу: подписи Chrome бывают на языке человека, папка - та, что IDE разложила сама.
 */
export const browserInstallPrompt = (extensionDir: string): string =>
  [
    'Install the Agentic Workstation extension in my Google Chrome with the Computer Use tools, so the Browser Use connector works. I am watching your pointer: go step by step and use steps calls where you can.',
    `1. Bring Chrome to the front (open_app "Google Chrome"), open a new tab and go to ${CHROME_EXTENSIONS_URL}.`,
    '2. Turn on Developer mode at the top right if it is off.',
    `3. Click Load unpacked and choose this folder in the file dialog: ${extensionDir} (press cmd+shift+g in the dialog, type the path, Return, then confirm).`,
    '4. Pin the extension: the puzzle icon right of the address bar, then the pin next to Agentic Workstation.',
    '5. Open the extension popup and check it says it is connected.',
    'Chrome labels may be in my language. If Chrome has several profiles open, ask me which of them need the extension and do it in each. Do not touch anything else, then tell me in a sentence or two what you did.',
  ].join('\n')

/**
 * Вход в IDE снаружи (ADR 0090): сервер workstation на постоянном порту 127.0.0.1 для чужих
 * агентов - Claude Code в терминале, Codex, Antigravity CLI, Kimi Code, любого клиента MCP.
 * off - выключен человеком; on - слушает; port-busy - порт занят другим процессом; failed - не
 * поднялся по другой причине.
 */
export type OutsideStatus = 'off' | 'on' | 'port-busy' | 'failed'

export type OutsideAccessState = {
  enabled: boolean
  status: OutsideStatus
  /** Адрес сервера без ключа; ключ окно не видит - он уходит в буфер обмена из главного процесса. */
  url: string
  /** Шифрования хранилища нет - ключ не сохранить, включить нельзя. */
  vault: boolean
}

/**
 * Что положить в буфер обмена: команда Claude Code, запись Codex, команда Antigravity CLI, запись
 * Kimi Code, JSON для любого клиента.
 */
export type OutsideCopy = 'claude' | 'codex' | 'antigravity' | 'kimi' | 'json'

export const OUTSIDE_COPIES: readonly OutsideCopy[] = [
  'claude',
  'codex',
  'antigravity',
  'kimi',
  'json',
]

export type ConnectorsState = {
  connectors: Connector[]
  /** Свои типы коннекторов - и те, что подключают один раз. */
  types: CustomType[]
  google: GoogleAppState
  /** Шифрование хранилища секретов доступно. Нет - вход не сохранить. */
  vault: boolean
  /** Прежнее хранилище не расшифровалось и отложено рядом: входы надо сделать заново. */
  vaultReset: boolean
  /** Работы ИИ над новыми коннекторами (ADR 0050), новые - первыми. */
  aiJobs: AiJob[]
  browser: BrowserState
  /** Готовность Computer Use: система и разрешения macOS (ADR 0057). */
  computer: ComputerState
  /** Вход в IDE снаружи (ADR 0090). */
  outside: OutsideAccessState
}

/**
 * Новый свой тип и его первое подключение: имя типа (с заглавной его делает главный
 * процесс), можно ли подключать несколько раз и подпись подключения - нужна, только если
 * можно.
 */
export type NewTypeFields = { name: string; multiple: boolean; label: string }

export type AddConnectorRequest =
  | { kind: 'gmail' | 'calendar' | 'notion' | 'atlassian'; label: string }
  /** Браузер для ИИ (ADR 0040): один на IDE, подпись и имя сервера постоянные. */
  | { kind: 'browser' }
  /** Computer Use (ADR 0057): мышь у машины одна - и коннектор один, имя сервера постоянное. */
  | { kind: 'computer' }
  /**
   * Walkthrough (ADR 0134): показ один на IDE, как Computer Use, и добавляется только поверх
   * включённых Computer Use и Browser.
   */
  | { kind: 'walkthrough' }
  /** Личный токен API Todoist: с ним официальный MCP Todoist пускает без входа в браузере. */
  | { kind: 'todoist'; label: string; token: string }
  | { kind: 'slack'; label: string; clientId: string; clientSecret: string }
  /**
   * Playwright: профиль, папка сохранённого (~ раскрывает главный процесс), скрытый браузер и
   * версия пакета (пусто - latest).
   */
  | {
      kind: 'playwright'
      label: string
      profile: PlaywrightProfile
      profileDir: string
      headless: boolean
      version: string
    }
  | ({ kind: 'mcp'; url: string; auth: McpAuth; token: string } & NewTypeFields)
  /** Строка команды и переменные окружения KEY=value - разбирает главный процесс. */
  | ({ kind: 'command'; commandLine: string; envLine: string } & NewTypeFields)
  /** Описание от ИИ, ключ (или пароль Basic) и логин Basic. */
  | ({ kind: 'http'; spec: HttpConnectorSpec; secret: string; username: string } & NewTypeFields)

/**
 * Ещё одно подключение своего типа: подпись и вход этого подключения - ключ своего MCP,
 * ключ (или пароль Basic) и логин коннектора от ИИ. Чем работает, берётся у типа.
 */
export type AddToTypeRequest = {
  typeId: string
  label: string
  token: string
  secret: string
  username: string
}

/** Что меняется у своего типа: имя (имена серверов остаются) и «несколько раз». */
export type UpdateTypeRequest = { typeId: string; name?: string; multiple?: boolean }

/** Почему коннектор не добавлен. */
export type AddConnectorError =
  | 'bad-name'
  | 'bad-label'
  | 'name-taken'
  | 'bad-url'
  | 'bad-command'
  | 'bad-profile'
  | 'bad-version'
  | 'bad-spec'
  | 'missing-secret'
  | 'vault-unavailable'
  | 'google-app-missing'
  /** Walkthrough без включённых Computer Use и Browser (ADR 0134). */
  | 'walkthrough-needs'
  | 'failed'

export type AddConnectorOutcome = {
  state: ConnectorsState
  error: AddConnectorError | null
  /** id нового коннектора: окно сразу открывает его карточку. */
  id: string | null
}

/** Почему клиент Google не принят. cancelled - человек закрыл выбор файла. */
export type GoogleAppError = 'bad-file' | 'not-desktop-client' | 'vault-unavailable' | 'cancelled'

export type GoogleAppOutcome = {
  state: ConnectorsState
  error: GoogleAppError | null
}

/**
 * Приложение ИИ на этом Mac, которое умеет работать в браузере человека: ему IDE отдаёт
 * настройку, которую в самой IDE не сделать (клиент Google в Cloud Console).
 */
export type AgentApp = 'claude' | 'codex'

export const AGENT_APPS: readonly AgentApp[] = ['claude', 'codex']

/**
 * Почему сервер не взять: имя уже занято коннектором, повтор имени в самом списке, имя
 * без латиницы и цифр (из него не выйдет имя сервера).
 */
export type ImportBlock = 'taken' | 'duplicate' | 'bad-name'

/** MCP-сервер из конфига Claude Code, который можно взять коннектором. */
export type ImportCandidate = {
  /** Ключ кандидата: область, проект и имя - по нему просят импорт. */
  key: string
  name: string
  /**
   * Имя сервера в IDE. Отличается от name - правила и хуки на mcp__<name>__* с ним не
   * совпадут, это видно в списке. У bad-name - пусто.
   */
  serverName: string
  kind: 'mcp' | 'command'
  /** Команда или адрес - ключи замаскированы. */
  target: string
  /** user - для всех проектов, local и project - для одного (projectPath). */
  scope: 'user' | 'local' | 'project'
  projectPath: string | null
  /** Вход у сервера был через OAuth Claude Code: в IDE войти заново. */
  needsSignIn: boolean
  blocked: ImportBlock | null
  /**
   * Сервер из .mcp.json, который человек ещё не одобрил в Claude Code. Отклонённые не
   * предлагаются вовсе.
   */
  pending: boolean
}

/**
 * Почему выбранный сервер не перенёсся: имя заняли, в конфиге переменная, которой нет в
 * оболочке, сервер по адресу не ответил на пробе (вход не узнать), нет шифрования для
 * ключей, прочее.
 */
export type ImportSkipReason = 'taken' | 'variable' | 'unreachable' | 'vault-unavailable' | 'failed'

export type ImportOutcome = {
  state: ConnectorsState
  imported: number
  skipped: { name: string; reason: ImportSkipReason }[]
}
