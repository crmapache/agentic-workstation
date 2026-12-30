import { isAgentGroup } from '@agentic-workstation/browser-protocol/protocol'
import type { BrowserMethod, BrowserMethods } from '@agentic-workstation/browser-protocol/protocol'

import type { AgentCall } from './browser-agent.types'
import { BrowserError, frameBlockedText } from './browser-error'
import type { HubPort } from './browser-hub'
import type { BrowserLive } from './browser-live'
import { tabKey } from './browser-sessions'
import type { HeldTab, SessionEnd, BrowserSession, BrowserSessions } from './browser-sessions'
import { HUMAN_MOTION } from './human-motion'
import type { Pace, Motion } from './human-motion'
import type { LoadWaitList } from './load-waits'
import { Page } from './page'
import { settleDocument } from './page-documents'
import { freeFileChooser, holdFileChooser } from './page-files'
import { sitePace } from './site-pace'
import { thaw } from './tab-thaw'

export type ControlDeps = {
  hub: HubPort
  sessions: BrowserSessions
  loads: LoadWaitList
  now: () => number
  pushSummaries: (profileKey: string) => void
  /** Время и случайность руки: живые у агента, мгновенные в тестах. */
  motion: Motion
  /** Темп руки по сайту (site-pace.ts); нет - темп motion. */
  sitePace?: ((page: Page) => Promise<Pace>) | undefined
  /** Живая картинка вкладки (ADR 0310): какая вкладка в работе и жив ли её отладчик. */
  live?: BrowserLive | undefined
}

/** CDP-домены, без которых не работают снимок, консоль и ожидание загрузки. */
const DOMAINS = ['Page.enable', 'Runtime.enable', 'Log.enable']

const offLimits = (tab: HeldTab, reason: string) =>
  `${reason} Chrome keeps extensions out of chrome:// pages, the Chrome Web Store and file: pages without file access. ${
    tab.owned ? 'It is still your tab: close it with close_tab.' : 'The tab was released.'
  } Open another tab or take a different one, or use the computer tools of the Computer Use connector if you have them.`

/**
 * Отладчик и рамка во вкладках сессий (ADR 0040): подключить на время работы, отпустить,
 * закончить сессию, сверить вкладки с вернувшимся профилем. Реестр сессий - BrowserSessions,
 * связь с Chrome - здесь.
 */
export class TabControl {
  constructor(private readonly deps: ControlDeps) {}

  /**
   * Вкладка для вызова инструмента: разбужена, отладчик подключается, если его ещё нет. В проекте с
   * замком (guardsFiles, ADR 0302) окно выбора файла в ней придержано.
   */
  async attach(
    session: BrowserSession,
    tab: HeldTab,
    { signal, guardsFiles = false }: Pick<AgentCall, 'signal' | 'guardsFiles'>,
  ): Promise<Page> {
    const page = new Page(
      this.deps.hub,
      tab,
      this.deps.loads,
      signal,
      () => this.connect(session, tab, signal),
      this.deps.motion,
      () => {
        tab.lastUsed = this.deps.now()
      },
      // Темп руки по сайту (ADR 0216) - у живой руки; рука, подменённая тестом, идёт своим темпом.
      this.deps.sitePace ?? (this.deps.motion === HUMAN_MOTION ? sitePace : undefined),
    )

    tab.lastUsed = this.deps.now()
    tab.guardsFiles = guardsFiles

    if (!tab.attached) await this.connect(session, tab, signal)
    else this.deps.live?.sync()

    await thaw(this.deps.hub, tab)
    if (tab.guardsFiles) await holdFileChooser(page)
    else if (tab.holdsChooser) await freeFileChooser(page)
    await settleDocument(page)

    return page
  }

  /**
   * Отладчик и рамка с курсором уходят из вкладки. Так отпускают взятую вкладку (она остаётся
   * человеку) и так вкладка сессии отдыхает, пока агент не работает (tab-rest.ts): следующий
   * вызов подключит её снова.
   */
  async letGo(tab: HeldTab): Promise<void> {
    tab.attached = false
    tab.framed = false
    this.deps.live?.sync()
    await this.quiet(tab.profileKey, 'debugger.detach', { tabId: tab.tabId })
    await this.quiet(tab.profileKey, 'overlay.frame', { tabId: tab.tabId, on: false })
  }

  /**
   * Конец хода или сессии. Свои вкладки закрываются, только если они всё ещё в группе: вкладку,
   * которую человек вытащил, он оставил себе - её, как и взятые по ссылке, отпускают. Остальных
   * вкладок группы это не касается: там вкладки соседних агентов, проверок и человека (ADR 0273).
   * Профилей может быть несколько - у каждого свой список вкладок.
   */
  async finish(end: SessionEnd): Promise<{ closed: number; released: number }> {
    if (!end.owned.length && !end.taken.length) return { closed: 0, released: 0 }
    const profiles = [...new Set(end.owned.map((tab) => tab.profileKey))]
    const listings = new Map(
      await Promise.all(
        profiles.map(
          async (profileKey) =>
            [
              profileKey,
              await this.deps.hub.request(profileKey, 'tabs.list', {}).catch(() => null),
            ] as const,
        ),
      ),
    )
    const isInGroup = (tab: HeldTab) => {
      const listing = listings.get(tab.profileKey)
      const now = listing?.tabs.find((item) => item.tabId === tab.tabId)?.groupId ?? -1

      return now >= 0 && (now === tab.groupId || now === listing?.agentGroupId)
    }
    const close = end.owned.filter(isInGroup)
    const release = [...end.taken, ...end.owned.filter((tab) => !close.includes(tab))]

    for (const profileKey of profiles) {
      const closing = close.filter((tab) => tab.profileKey === profileKey)

      if (closing.length) {
        await this.quiet(profileKey, 'tabs.close', { tabIds: closing.map((tab) => tab.tabId) })
      }
    }

    for (const tab of release) await this.letGo(tab)

    for (const profileKey of new Set([...end.owned, ...end.taken].map((tab) => tab.profileKey))) {
      this.deps.pushSummaries(profileKey)
    }

    return { closed: close.length, released: release.length }
  }

  /**
   * Профиль вернулся (новый hello): отладчики прежней связи сняты, а вкладки надо сверить.
   * Chrome перезапустился (другая метка запуска) - id вкладок розданы заново, прежние
   * вкладки не наши. Иначе живые остаются, закрытые за это время уходят, а оставленные человеку
   * прошлым запуском IDE возвращаются своим разговорам. Сводка уходит всегда, даже пустая: по ней расширение закрывает вкладки агента,
   * о которых IDE не знает (IDE упала и поднялась заново).
   */
  async reconcile(profileKey: string): Promise<void> {
    const held = this.deps.sessions.heldIn(profileKey)
    const launch = this.deps.hub.profile(profileKey)?.launch ?? ''

    for (const { tab } of held) tab.attached = false

    const listing = await this.deps.hub.request(profileKey, 'tabs.list', {}).catch(() => null)

    if (listing) {
      const alive = new Set(listing.tabs.map((tab) => tab.tabId))

      for (const { session, tab } of held) {
        if (tab.launch === launch && alive.has(tab.tabId)) tab.offline = false
        else this.deps.sessions.drop(session, tab.key)
      }

      const group = listing.groups.find((item) => item.groupId === listing.agentGroupId)

      this.deps.sessions.groupSeen(
        profileKey,
        (group ?? listing.groups.find(isAgentGroup))?.groupId ?? null,
      )
      this.adopt(profileKey, launch, listing)
    }

    this.deps.pushSummaries(profileKey)
  }

  /**
   * Вкладки, которые агенты оставили человеку до перезапуска IDE (их помнит расширение), - снова у
   * своих разговоров: разговор закроет их, если его закроют, и допишет, если к ним вернётся.
   */
  private adopt(
    profileKey: string,
    launch: string,
    { tabs, agentGroupId }: BrowserMethods['tabs.list']['result'],
  ): void {
    const { sessions } = this.deps

    for (const { tabId, groupId, url, left } of tabs) {
      if (!left || groupId !== agentGroupId || sessions.holderOf(tabKey(profileKey, tabId)))
        continue

      const session = sessions.ensure(left.id, left.title)
      const tab = sessions.hold(session, profileKey, tabId, true, this.deps.now())

      session.profileKey ??= profileKey

      if (tab) Object.assign(tab, { groupId, url, launch, left: 'before' })
    }
  }

  private async connect(
    session: BrowserSession,
    tab: HeldTab,
    signal: AbortSignal | undefined,
  ): Promise<void> {
    const { hub } = this.deps

    try {
      await hub.request(tab.profileKey, 'debugger.attach', { tabId: tab.tabId }, { signal })
    } catch (error) {
      if (error instanceof BrowserError && error.code === 'attach-failed') {
        throw await this.offLimits(session, tab, error.message)
      }

      // Закрыл кадр, а не страница: вкладка остаётся за сессией, следующий вызов попробует снова.
      if (error instanceof BrowserError && error.code === 'blocked-frame') {
        throw new BrowserError('blocked-frame', frameBlockedText(error.message))
      }

      throw error
    }

    tab.attached = true
    tab.offline = false
    tab.holdsChooser = false

    for (const method of DOMAINS) await this.cdpQuiet(tab, method)

    // Фоновая вкладка считает себя в фокусе: поля принимают ввод, как у человека.
    await this.cdpQuiet(tab, 'Emulation.setFocusEmulationEnabled', { enabled: true })
    await this.quiet(tab.profileKey, 'overlay.frame', { tabId: tab.tabId, on: true })
    tab.framed = true
    this.deps.live?.connected(tab)
  }

  /**
   * К вкладке нельзя подключиться (магазин расширений, chrome://, file: без доступа): она не
   * должна застрять текущей. Взятая - отпускается, своя - остаётся в группе до finish.
   */
  private async offLimits(
    session: BrowserSession,
    tab: HeldTab,
    reason: string,
  ): Promise<BrowserError> {
    this.deps.sessions.moveCurrentFrom(session, tab.key)

    if (!tab.owned) {
      this.deps.sessions.drop(session, tab.key)
      await this.letGo(tab)
      this.deps.pushSummaries(tab.profileKey)
    }

    return new BrowserError('attach-failed', offLimits(tab, reason))
  }

  private cdpQuiet(tab: HeldTab, method: string, params: Record<string, unknown> = {}) {
    return this.quiet(tab.profileKey, 'cdp', { tabId: tab.tabId, method, params })
  }

  /** Запрос, отказ которого ничего не меняет: вкладку уже закрыли, профиль отключился. */
  private async quiet<M extends BrowserMethod>(
    profileKey: string,
    method: M,
    params: BrowserMethods[M]['params'],
  ): Promise<void> {
    await this.deps.hub.request(profileKey, method, params).catch(() => undefined)
  }
}
