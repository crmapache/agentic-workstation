import { basename } from 'node:path'

import type { TabInfo } from '@agentic-workstation/browser-protocol/protocol'
import { sameTabTitle } from '@agentic-workstation/browser-protocol/tab-reference'

import { noTab, otherTitle, staleReference } from './browser-agent-words'
import type { AgentCall, WantedTab, AgentOptions } from './browser-agent.types'
import { TabControl } from './browser-control'
import { BrowserError } from './browser-error'
import { handleBrowserEvent } from './browser-events'
import type { EventContext } from './browser-events'
import type { HubPort, BrowserProfile } from './browser-hub'
import { sessionIdOf, SessionLaunches, SESSION_GRACE_MS } from './browser-launches'
import type { BrowserLive } from './browser-live'
import { heldTabOf, BrowserSessions } from './browser-sessions'
import type { HeldTab, BrowserSession } from './browser-sessions'
import type { ProfileOpening } from './chrome-profiles'
import { HUMAN_MOTION } from './human-motion'
import { LeftTabs } from './left-tabs'
import { LoadWaitList } from './load-waits'
import type { Page } from './page'
import { callProfile, pickProfile, listProfiles } from './profile-pick'
import { TabOpening } from './tab-opening'
import { TabRest } from './tab-rest'
import { TurnEnd } from './turn-end'

export type { AgentCall, WantedTab } from './browser-agent.types'

/**
 * Вкладка, которую агент не трогал минуту, отдыхает: отладчик и рамка с курсором уходят
 * (tab-rest.ts), даже если разговор ещё работает - пишет код, а не ходит по страницам.
 */
export const IDLE_DETACH_MS = 60_000
const IDLE_CHECK_MS = 15_000

/** Сколько выход IDE ждёт, пока расширение закроет вкладки агентов. */
const DISPOSE_WAIT_MS = 3000

const ENDED = 'This conversation process has ended.'

/**
 * Браузер для агентов (ADR 0040): сессия на разговор, отладчик - на время работы, события
 * расширения (человек закрыл вкладку или группу, нажал Stop, отключил отладчик). Инструменты
 * (connectors/kinds/browser) зовут его методы.
 */
export class BrowserAgent {
  readonly sessions = new BrowserSessions()
  private readonly loads = new LoadWaitList()
  /** Что сказать модели на следующий вызов вместо ответа: человек остановил сессию. */
  private readonly notices = new Map<string, string>()
  private readonly launches: SessionLaunches
  private readonly control: TabControl
  private readonly rest: TabRest
  private readonly unsubscribe: (() => void)[]
  private readonly idleTimer: ReturnType<typeof setInterval>
  private readonly now: () => number
  private readonly projectProfile: (projectPath: string) => string | null
  private readonly openProfile: ((name: string) => Promise<ProfileOpening>) | undefined
  private readonly opening: TabOpening
  private readonly left: LeftTabs
  private readonly turns: TurnEnd
  private readonly live: BrowserLive | undefined

  constructor(
    readonly hub: HubPort,
    {
      now = Date.now,
      graceMs = SESSION_GRACE_MS,
      motion = HUMAN_MOTION,
      projectProfile = () => null,
      openProfile,
      talk,
      live,
    }: AgentOptions = {},
  ) {
    this.now = now
    this.live = live
    this.projectProfile = projectProfile
    this.openProfile = openProfile
    this.opening = new TabOpening(hub, this.sessions)
    this.left = new LeftTabs(hub)

    const context: EventContext = {
      hub,
      sessions: this.sessions,
      loads: this.loads,
      notices: this.notices,
      now,
      finish: (sessionId) => this.finish(sessionId),
      pushSummaries: this.pushSummaries,
      live,
    }

    this.control = new TabControl({
      hub,
      sessions: this.sessions,
      loads: this.loads,
      now,
      pushSummaries: this.pushSummaries,
      motion,
      live,
    })
    this.rest = new TabRest(
      this.sessions,
      (tab) => this.control.letGo(tab),
      async (sessionId) => {
        await this.control.finish({ owned: this.sessions.endTurn(sessionId), taken: [] })
      },
    )
    this.turns = new TurnEnd(this.rest, talk)
    this.launches = new SessionLaunches((id, closed) => this.expire(id, closed), graceMs)
    this.unsubscribe = [
      this.turns.listen(),
      ...(live ? [live.attach(hub, this.sessions)] : []),
      ...(talk ? [talk.onCompacted((id) => this.sessions.forgetSnapshots(id))] : []),
      hub.onEvent((profileKey, event) => handleBrowserEvent(context, profileKey, event)),
      hub.onLink((profileKey, up) => {
        if (up) return void this.control.reconcile(profileKey)

        this.sessions.profileOffline(profileKey)
        live?.sync()
      }),
    ]
    this.idleTimer = setInterval(() => this.rest.sweep(this.now(), IDLE_DETACH_MS), IDLE_CHECK_MS)
    this.idleTimer.unref()
  }

  profiles(): BrowserProfile[] {
    return this.hub.profiles()
  }

  /**
   * Сессия вызова. Процесс уже кончился - отказ: его вызов не должен открыть вкладку, которую
   * некому закрыть. Остановленная человеком - один раз отказ с объяснением, потом снова можно.
   */
  session(call: AgentCall): BrowserSession {
    if (this.launches.isReleased(call.launchId)) throw new BrowserError('aborted', ENDED)

    const id = sessionIdOf(call)
    const notice = this.notices.get(id)

    if (notice) {
      this.notices.delete(id)
      throw new BrowserError('aborted', notice)
    }

    this.launches.touch(call)

    return this.sessions.ensure(
      id,
      call.title ?? (call.projectPath ? basename(call.projectPath) : 'Agent'),
    )
  }

  /** Заметки для модели, накопленные сессией вызова: уходят с ответом один раз. */
  takeNotes(call: AgentCall): string[] {
    return this.sessions.get(sessionIdOf(call))?.notes.splice(0) ?? []
  }

  /**
   * Профиль по ключу или имени; не задан - профиль сессии, потом профиль проекта
   * (ADR 0053), потом единственный. Имя у двух профилей одно («Google Chrome» в двух окнах) -
   * отказ со списком ключей, а не первый попавшийся.
   */
  pickProfile(
    session: BrowserSession,
    wanted: string | undefined,
    projectPath: string | null = null,
  ): string {
    return pickProfile(this.hub.profiles(), {
      wanted,
      sessionKey: session.profileKey,
      preferred: () => (projectPath ? this.projectProfile(projectPath) : null),
    })
  }

  /** Профиль вызова; названный и закрытый IDE открывает сама (callProfile, ADR 0053). */
  private profileOf(session: BrowserSession, wanted: string | undefined, call: AgentCall) {
    const named = call.pinnedProfile ?? wanted
    const { projectPath, signal } = call

    return callProfile(this.hub, {
      pick: () => this.pickProfile(session, named, projectPath),
      name: () => named ?? (projectPath ? this.projectProfile(projectPath) : null),
      open: this.openProfile,
      signal,
    })
  }

  /**
   * Новая неактивная вкладка в общей группе; становится текущей сессии. Открытие не отменяется по
   * сигналу посреди пути: вкладку, которую Chrome уже открыл, некому было бы закрыть. Отмену
   * и конец сессии проверяет ответ - тогда новая вкладка сразу закрывается.
   */
  async open(call: AgentCall, url: string, profile?: string): Promise<Page> {
    const session = this.session(call)
    const profileKey = await this.profileOf(session, profile, call)
    const tab = await this.openHeld(session, profileKey, url, call.signal)
    const page = await this.control.attach(session, tab, call)

    if (url) await page.settle(url, 15_000)

    return page
  }

  /**
   * Новая неактивная вкладка в общей группе (ADR 0273) - без отладчика, курсора и рамки. keep -
   * вкладка проверки задания (ADR 0241): Chrome её не выгружает и не делает активной.
   */
  async openHeld(
    session: BrowserSession,
    profileKey: string,
    url: string,
    signal: AbortSignal | undefined,
    keep = false,
  ): Promise<HeldTab> {
    const opened = await this.opening.open(profileKey, url, keep)

    if (!this.isLive(session) || signal?.aborted) {
      await this.hub
        .request(profileKey, 'tabs.close', { tabIds: [opened.tab.tabId] })
        .catch(() => undefined)
      throw new BrowserError('aborted', 'The call was cancelled.')
    }

    session.profileKey = profileKey
    session.closed = []

    const tab = this.hold(session, profileKey, opened.tab, true)

    if (!tab)
      throw new BrowserError('failed', 'The new tab is already held by another conversation.')

    tab.groupId = opened.groupId

    this.pushSummaries(profileKey)

    return tab
  }

  /**
   * Взять вкладку человека по ссылке: остаётся на своём месте, получает рамку. Ссылка из
   * прежнего запуска Chrome (другая метка) не принимается: id вкладок после перезапуска
   * розданы заново. Ссылку без метки сверяет заголовок, если он есть.
   */
  async take(call: AgentCall, wanted: WantedTab & { profileKey: string }): Promise<Page> {
    const session = this.session(call)
    const { profileKey, tabId } = wanted
    const profile = this.hub.profile(profileKey)

    if (!profile) {
      throw new BrowserError(
        'profile-offline',
        `Chrome profile ${profileKey} is not connected. ${listProfiles(this.hub.profiles())}`,
      )
    }

    if (wanted.launch && profile.launch && wanted.launch !== profile.launch) {
      throw new BrowserError('no-tab', staleReference(tabId))
    }

    const info = await this.hub.request(profileKey, 'tabs.get', { tabId }, { signal: call.signal })

    if (!info) throw new BrowserError('no-tab', `Tab ${tabId} is not open in that Chrome profile.`)

    if (!wanted.launch && wanted.title && !sameTabTitle(wanted.title, info.title)) {
      throw new BrowserError('no-tab', otherTitle(tabId, info.title, wanted.title))
    }

    if (!this.isLive(session)) throw new BrowserError('aborted', 'The call was cancelled.')

    const tab = this.hold(session, profileKey, info, false)

    if (!tab) {
      throw new BrowserError(
        'bad-request',
        'Another conversation is working in this tab right now.',
      )
    }

    this.pushSummaries(profileKey)

    const page = await this.control.attach(session, tab, call)

    if (!this.isLive(session)) {
      await this.control.letGo(tab)
      throw new BrowserError('aborted', 'The call was cancelled.')
    }

    return page
  }

  /**
   * Вкладка для действия: текущая сессии или названная. Вкладку, которую сессия ещё не держит,
   * берёт сама - ссылка от человека уже разрешение.
   */
  async page(call: AgentCall, wanted?: WantedTab): Promise<Page> {
    const session = this.session(call)
    const held = heldTabOf(session, wanted)

    if (held) {
      session.current = held.key
      this.left.workAgain(session, held)

      return this.control.attach(session, held, call)
    }

    if (!wanted) throw new BrowserError('bad-request', noTab(session.closed))

    const profileKey = wanted.profileKey ?? (await this.profileOf(session, undefined, call))

    return this.take(call, { ...wanted, profileKey })
  }

  /**
   * Оставить вкладку человеку после конца хода (ADR 0273): заполненная форма, черновик, страница
   * входа, где ждут его код. false - вкладка и так его: взятую по ссылке IDE не закрывает.
   */
  leaveOpen(call: AgentCall, wanted?: WantedTab): { tab: HeldTab; left: boolean } {
    const session = this.session(call)
    const tab = this.heldFor(session, wanted)

    return { tab, left: this.left.leave(session, tab) }
  }

  /**
   * Закрыть вкладку сессии (свою или взятую). Отладчик не нужен: вкладку, к которой Chrome не
   * пускает расширения, тоже можно закрыть.
   */
  async closeTab(call: AgentCall, wanted?: WantedTab): Promise<HeldTab> {
    const session = this.session(call)
    const tab = this.heldFor(session, wanted)

    this.sessions.drop(session, tab.key)
    await this.hub.request(tab.profileKey, 'tabs.close', { tabIds: [tab.tabId] })
    this.pushSummaries(tab.profileKey)

    return tab
  }

  /**
   * Конец работы сессии (TabControl.finish); сессии нет - ничего. keepLeft - вкладки, оставленные
   * человеку, остаются: так кончают все, кроме него самого (Stop) и закрытого разговора.
   */
  async finish(sessionId: string, keepLeft = false): Promise<{ closed: number; released: number }> {
    const end = this.sessions.end(sessionId, keepLeft)

    this.launches.forget(sessionId)
    this.turns.forget(sessionId)

    return end ? this.control.finish(end) : { closed: 0, released: 0 }
  }

  /** Инструмент finish: сессия разговора этого вызова. */
  finishCall(call: AgentCall): Promise<{ closed: number; released: number }> {
    return this.finish(sessionIdOf(call), true)
  }

  /** Вызов инструмента: пока он идёт, вкладки его сессии не отдыхают (TabRest). */
  during<T>(call: AgentCall, work: () => Promise<T>): Promise<T> {
    this.turns.forget(sessionIdOf(call))

    return this.rest.during(sessionIdOf(call), work)
  }

  /** Ход кончился, и фоновой работы у разговора нет: его вкладки закрываются (TurnEnd). */
  idle(conversationId: string): void {
    this.turns.ended(conversationId)
  }

  /**
   * Процесс разговора кончился: его работа встала, а сессия ждёт следующий процесс
   * (SessionLaunches).
   */
  release(launch: { id: string; conversationId: string | null }): void {
    this.launches.release(launch)

    if (launch.conversationId) this.rest.idle(launch.conversationId)
  }

  /** Разговор закрыт насовсем (закрыли вкладку): его вкладки - как по finish, сразу. */
  endConversation(conversationId: string): void {
    this.launches.end(conversationId)
  }

  /**
   * Коннектор выключен, удалён или IDE выходит: закрыть все сессии. Вкладки, оставленные человеку,
   * переживают выход: их помнит расширение, и вернувшаяся IDE узнаёт их (TabControl.adopt). Выход IDE ждёт этого, но не
   * дольше DISPOSE_WAIT_MS - зависшее расширение не должно держать выход.
   */
  async dispose(): Promise<void> {
    clearInterval(this.idleTimer)
    this.launches.dispose()

    for (const off of this.unsubscribe) off()

    await Promise.race([
      Promise.allSettled(this.sessions.all().map((session) => this.finish(session.id, true))),
      new Promise((resolve) => setTimeout(resolve, DISPOSE_WAIT_MS).unref()),
    ])
  }

  /** Вкладка сессии для инструмента, которому отладчик не нужен; её нет - отказ. */
  private heldFor(session: BrowserSession, wanted: WantedTab | undefined): HeldTab {
    const tab = heldTabOf(session, wanted)

    if (tab) return tab

    throw new BrowserError(
      'bad-request',
      wanted ? `You don't hold tab ${wanted.tabId}: take it first.` : noTab(session.closed),
    )
  }

  /** Сессия ещё та же: её не закончили (finish, Stop, конец разговора), пока шёл запрос. */
  private isLive(session: BrowserSession): boolean {
    return this.sessions.get(session.id) === session
  }

  /** Взять вкладку в сессию вместе с адресом и меткой запуска Chrome; её держит другая - null. */
  private hold(session: BrowserSession, profileKey: string, info: TabInfo, owned: boolean) {
    const launch = this.hub.profile(profileKey)?.launch ?? ''
    const tab = this.sessions.hold(session, profileKey, info.tabId, owned, this.now())

    return tab && Object.assign(tab, { url: info.url, launch })
  }

  /** Сессию пора закончить (её разговор не вернулся или закрыт). */
  private expire(sessionId: string, closed: boolean): void {
    this.notices.delete(sessionId)
    void this.finish(sessionId, !closed).catch((error: unknown) => {
      console.warn('[browser] сессия не закрылась', error)
    })
  }

  /**
   * Сводка сессий профиля - расширению: по ней оно знает, какие вкладки агента живы. Живая картинка
   * сверяется тогда же: вкладку открыли, отпустили или закрыли.
   */
  readonly pushSummaries = (profileKey: string): void => {
    this.live?.sync()
    void this.hub
      .request(profileKey, 'sessions.set', { sessions: this.sessions.summaries(profileKey) })
      .catch(() => undefined)
  }
}
