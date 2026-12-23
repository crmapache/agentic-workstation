import type { AgentCall, BrowserAgent } from './browser-agent'
import { BrowserError } from './browser-error'
import type { HeldTab, BrowserSession } from './browser-sessions'
import { exceptionText } from './page-nodes'
import { thaw } from './tab-thaw'

/**
 * Браузер для проверки перед запуском задания (ADR 0241): команда проверки читает страницу в
 * постоянной фоновой вкладке Chrome человека. Вкладка - своя у задания и адреса, в общей группе
 * «AW» (ADR 0273), неактивная навсегда: IDE её не кликает, не перезагружает и не делает текущей. Отладчик
 * подключается только на время чтения и без эмуляции фокуса, рамки и курсора: страница вроде
 * Teams, решив, что её смотрят, отметила бы чат прочитанным.
 */

/** Имя сессии проверок в окне расширения. */
const CHECKS_TITLE = 'Checks'

/** Сколько ждать, пока новая вкладка проверки загрузится, прежде чем читать. */
const LOAD_WAIT_MS = 30_000
const LOAD_POLL_MS = 500

/**
 * Сколько молчавшая страница отвечает на «1», прежде чем считать её зависшей. Долгое выражение на
 * живой странице тоже выходит за срок, но на «1» она отвечает сразу.
 */
const PING_MS = 3_000

/** Сколько ждать гибели процесса зависшей страницы, прежде чем закрыть вкладку. */
const CRASH_MS = 500

/** Сессия браузера проверок задания: одна на задание, живёт, пока задание и коннектор. */
export const checkSessionOf = (taskId: string): string => `task-check:${taskId}`

/** origin адреса http(s); другое - null. */
export const httpOrigin = (url: string): string | null => {
  try {
    const parsed = new URL(url)

    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null
  } catch {
    return null
  }
}

export type CheckRead = {
  taskId: string
  projectPath: string
  /** Профиль Chrome задания (имя или ключ); пусто - профиль проекта или единственный. */
  profile: string
  /** Разрешённые адреса задания (origin). */
  origins: readonly string[]
  /** Какую страницу читать; её origin - ключ постоянной вкладки. */
  url: string
  /** Выражение JS; промис дожидается, ответ - значение JSON. */
  expression: string
  timeoutMs: number
  signal: AbortSignal
}

type EvaluateResult = {
  result?: { value?: unknown }
  exceptionDetails?: Parameters<typeof exceptionText>[0]
}

/**
 * Выражение под охраной адреса: страница сама сверяет свой origin в момент чтения - между
 * проверкой вкладки и чтением она могла уйти на вход или чужой сайт.
 */
export const guardedExpression = (origin: string, expression: string): string =>
  [
    '(async () => {',
    `  const allowed = ${JSON.stringify(origin)}`,
    "  if (location.origin !== allowed) throw new Error('The check tab is on ' + location.origin + ', not ' + allowed + '.')",
    `  return await (${expression}\n  )`,
    '})()',
  ].join('\n')

/** Не ответили в срок - или срок самой проверки вышел раньше, и её вызов оборвали. */
const isSilence = (error: unknown): boolean =>
  error instanceof BrowserError && (error.code === 'timeout' || error.code === 'aborted')

export class BrowserChecks {
  /** Какой адрес держит вкладка проверки: ушла с него - её закрывают и открывают заново. */
  private readonly wanted = new Map<string, string>()
  /**
   * Чтения одной вкладки (задание и адрес) - по очереди: два разом открыли бы две вкладки или
   * сняли бы отладчик друг у друга посреди чтения.
   */
  private readonly lines = new Map<string, Promise<unknown>>()

  constructor(
    private readonly agent: BrowserAgent,
    /** Коннектор Browser включён и виден в проекте задания. */
    private readonly usable: (projectPath: string) => boolean,
  ) {}

  async read(request: CheckRead): Promise<unknown> {
    if (!this.usable(request.projectPath)) {
      throw new BrowserError(
        'bad-request',
        'The Browser connector is turned off or not available in this project.',
      )
    }

    const origin = httpOrigin(request.url)

    if (!origin || !request.origins.includes(origin)) {
      throw new BrowserError(
        'bad-request',
        `${origin ?? request.url} is not an allowed address of this check (${request.origins.join(', ')}).`,
      )
    }

    const call: AgentCall = {
      launchId: null,
      conversationId: checkSessionOf(request.taskId),
      projectPath: request.projectPath,
      workDir: null,
      signal: request.signal,
      title: CHECKS_TITLE,
    }

    const key = `${request.taskId} ${origin}`
    const turn = (this.lines.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() => this.agent.during(call, () => this.readIn(call, origin, request)))

    this.lines.set(key, turn)

    try {
      return await turn
    } finally {
      if (this.lines.get(key) === turn) this.lines.delete(key)
    }
  }

  /** Одно чтение: сессия проверок задания, профиль, постоянная вкладка адреса и выражение. */
  private async readIn(call: AgentCall, origin: string, request: CheckRead): Promise<unknown> {
    const session = this.agent.session(call)
    const profileKey = this.agent.pickProfile(
      session,
      request.profile || undefined,
      request.projectPath,
    )
    const tab = await this.tabFor(session, call, profileKey, origin, request)

    return this.evaluate(call, tab, origin, request)
  }

  /**
   * Чтение не ответило: страница молчит и на «1» - зависла, и вкладка закрывается, чтобы следующая
   * проверка открыла новую. Иначе каждая брала бы ту же и молчала до срока. Ту, что человек смотрит
   * сейчас, не трогать. Процесс страницы сначала убивается: закрытая вкладка оставляет его крутиться,
   * и первая же новая вкладка того же сайта попадает в него и виснет сразу (ADR 0273). Страницу,
   * зависшую ещё до подключения, так не убить: тогда чтения вернутся со второй новой вкладки.
   */
  private async replaceHung(call: AgentCall, tab: HeldTab): Promise<void> {
    const { hub } = this.agent
    const { key, profileKey, tabId } = tab
    const ping = { tabId, method: 'Runtime.evaluate', params: { expression: '1' } }
    const isAlive = await hub.request(profileKey, 'cdp', ping, { timeoutMs: PING_MS }).then(
      () => true,
      (error: unknown) => !isSilence(error),
    )

    if (isAlive) return

    const info = await hub.request(profileKey, 'tabs.get', { tabId }).catch(() => null)

    if (!info || info.active) return

    // Ответа не будет: отвечать некому.
    await hub
      .request(
        profileKey,
        'cdp',
        { tabId, method: 'Page.crash', params: {} },
        { timeoutMs: CRASH_MS },
      )
      .catch(() => undefined)
    this.wanted.delete(key)
    await this.agent
      .closeTab({ ...call, signal: undefined }, { profileKey, tabId, launch: null, title: null })
      .catch(() => undefined)
  }

  /** Задание удалено или проверка без браузера: вкладки его проверок закрываются. */
  async forget(taskId: string): Promise<void> {
    await this.agent.finish(checkSessionOf(taskId))
  }

  /**
   * Постоянная вкладка адреса: живая на нём - она; закрытая - забыть; ушедшая на другой адрес -
   * закрыть (кроме той, что человек смотрит сейчас) и открыть заново.
   */
  private async tabFor(
    session: BrowserSession,
    call: AgentCall,
    profileKey: string,
    origin: string,
    request: CheckRead,
  ): Promise<HeldTab> {
    const { hub } = this.agent

    for (const tab of [...session.tabs.values()]) {
      if (tab.profileKey !== profileKey || this.wanted.get(tab.key) !== origin) continue

      const info = await hub.request(profileKey, 'tabs.get', { tabId: tab.tabId }).catch(() => null)

      if (info && info.status !== 'unloaded' && httpOrigin(info.url) === origin) return tab

      if (info?.active) {
        throw new BrowserError(
          'bad-request',
          `The check tab is in front of the person on ${info.url}; it is left alone until they leave it.`,
        )
      }

      this.wanted.delete(tab.key)
      await this.agent
        .closeTab(call, { profileKey, tabId: tab.tabId, launch: null, title: null })
        .catch(() => undefined)
    }

    const tab = await this.agent.openHeld(session, profileKey, request.url, request.signal, true)

    this.wanted.set(tab.key, origin)
    await this.loaded(tab, request.signal)

    return tab
  }

  /** Новая вкладка загрузилась (или вышел срок ожидания - читать всё равно, страница ответит). */
  private async loaded(tab: HeldTab, signal: AbortSignal) {
    const until = Date.now() + LOAD_WAIT_MS

    while (Date.now() < until && !signal.aborted) {
      const info = await this.agent.hub
        .request(tab.profileKey, 'tabs.get', { tabId: tab.tabId })
        .catch(() => null)

      if (!info || info.status === 'complete') return

      await new Promise((resolve) => setTimeout(resolve, LOAD_POLL_MS))
    }
  }

  /** Чтение: отладчик на миг, только Runtime.evaluate, без фокуса, рамки и курсора. */
  private async evaluate(
    call: AgentCall,
    tab: HeldTab,
    origin: string,
    request: CheckRead,
  ): Promise<unknown> {
    const { hub } = this.agent
    const { profileKey, tabId } = tab

    try {
      await hub.request(profileKey, 'debugger.attach', { tabId }, { signal: request.signal })
      await thaw(hub, tab)

      const result = (await hub.request(
        profileKey,
        'cdp',
        {
          tabId,
          method: 'Runtime.evaluate',
          params: {
            expression: guardedExpression(origin, request.expression),
            returnByValue: true,
            awaitPromise: true,
          },
        },
        { signal: request.signal, timeoutMs: request.timeoutMs },
      )) as EvaluateResult

      if (result.exceptionDetails) {
        throw new BrowserError('cdp', exceptionText(result.exceptionDetails))
      }

      return result.result?.value ?? null
    } catch (error) {
      // До отключения: заново к зависшей странице не подключиться, ни спросить её, ни убить.
      if (isSilence(error)) await this.replaceHung(call, tab)

      throw error
    } finally {
      await hub.request(profileKey, 'debugger.detach', { tabId }).catch(() => undefined)
    }
  }
}

/**
 * Связь проверок заданий с коннектором Browser: его источник ставит сюда чтение, когда
 * поднимается, и снимает, когда гаснет. Коннектора нет - проверке браузера нет.
 */
export class BrowserChecksLink {
  private current: BrowserChecks | null = null

  get checks(): BrowserChecks | null {
    return this.current
  }

  attach(checks: BrowserChecks): void {
    this.current = checks
  }

  detach(checks: BrowserChecks): void {
    if (this.current === checks) this.current = null
  }
}
