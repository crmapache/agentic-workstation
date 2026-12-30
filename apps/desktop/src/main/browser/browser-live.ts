import type { TabInfo } from '@agentic-workstation/browser-protocol/protocol'
import type { LivePicture } from '@agentic-workstation/live-view/view'

import type { LiveLook, LiveWish, LiveTimer, LiveSourcePort } from '../live-view/live-view.types'
import { liveTimer } from '../live-view/live-view.types'
import type { HubPort } from './browser-hub'
import { tabKey } from './browser-sessions'
import type { HeldTab, BrowserSessions } from './browser-sessions'
import { CAST_QUALITY, parseCastFrame } from './cast-frame'

/**
 * Сколько вкладка, которую показываем, должна помолчать, чтобы уступить место другой вкладке того
 * же разговора: два субагента в своих вкладках иначе перекидывали бы окошко на каждом шаге.
 */
export const SWITCH_QUIET_MS = 1200

/** Первый кадр мог прийтись на снимок модели и быть отброшен: столько ждать, прежде чем просить снова. */
const RETRY_MS = 400

type Taker = { wish: LiveWish; take: (picture: LivePicture) => void }

/** Трансляция разговора: какая вкладка идёт сейчас, кому и когда Chrome получил последнее «дальше». */
type Cast = {
  takers: Set<Taker>
  tab: HeldTab | null
  /** Размер окна страницы на последнем кадре: кадр снимка модели - другого размера. */
  size: string | null
  /** Прошлый кадр: страница «перерисовалась», а на вид та же - такой кадр никому не нужен. */
  last: Buffer | null
  ackAt: number
  cancelSwitch: (() => void) | null
  cancelRetry: (() => void) | null
}

/**
 * Живая картинка вкладки агента (ADR 0310): трансляция самого Chrome (`Page.startScreencast`) тем же
 * отладчиком, что ведёт вкладку. Chrome шлёт кадр, только когда страница перерисовалась, и ждёт
 * «дальше» на каждый: темп держит IDE. Курсор агента стоит в самой странице и виден в кадре. Вкладка
 * идёт и из фона: с подключённым отладчиком Chrome рисует её, как видимую.
 *
 * Модель этих кадров не получает: её снимки - `page-shot.ts`.
 */
export class BrowserLive implements LiveSourcePort {
  readonly kind = 'browser'
  private hub: HubPort | null = null
  private sessions: BrowserSessions | null = null
  private readonly casts = new Map<string, Cast>()
  private readonly titles = new Map<string, string>()
  private readonly listeners = new Set<(conversationId: string) => void>()
  private readonly timer: LiveTimer
  private readonly now: () => number

  constructor({
    timer = liveTimer,
    now = Date.now,
  }: { timer?: LiveTimer; now?: () => number } = {}) {
    this.timer = timer
    this.now = now
  }

  /** Агент браузера ожил (коннектор включён); ответ - его больше нет. */
  attach(hub: HubPort, sessions: BrowserSessions): () => void {
    this.hub = hub
    this.sessions = sessions

    return () => {
      if (this.sessions !== sessions) return

      this.sessions = null
      this.sync()
      this.hub = null
    }
  }

  onChange(listener: (conversationId: string) => void): () => void {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  look(conversationId: string): LiveLook | null {
    const tab = this.casts.get(conversationId)?.tab ?? this.workingTab(conversationId)

    if (!tab || !isLive(tab)) return null

    return { isPaused: false, title: this.titles.get(tab.key) ?? '', host: hostOf(tab.url) }
  }

  open(conversationId: string, wish: LiveWish, take: Taker['take']): () => void {
    const cast = this.casts.get(conversationId) ?? {
      takers: new Set(),
      tab: null,
      size: null,
      last: null,
      ackAt: 0,
      cancelSwitch: null,
      cancelRetry: null,
    }
    const taker = { wish, take }

    cast.takers.add(taker)
    this.casts.set(conversationId, cast)

    // Второму смотрящему нужен кадр сразу, а страница может стоять: трансляция - заново.
    if (cast.tab) this.start(cast, cast.tab)
    else this.follow(conversationId, cast)

    return () => {
      cast.takers.delete(taker)

      if (cast.takers.size || this.casts.get(conversationId) !== cast) return

      this.casts.delete(conversationId)
      this.halt(cast)
    }
  }

  /** Вкладки сессий поменялись: подключили, отпустили, закрыли, работа перешла в другую. */
  sync(): void {
    for (const [conversationId, cast] of this.casts) this.follow(conversationId, cast)
    for (const session of this.sessions?.all() ?? []) this.changed(session.id)
    for (const conversationId of this.casts.keys()) {
      if (!this.sessions?.get(conversationId)) this.changed(conversationId)
    }
    for (const key of this.titles.keys()) {
      if (!this.sessions?.holderOf(key)) this.titles.delete(key)
    }
  }

  /** Отладчик подключён к вкладке заново: трансляция прежнего ушла вместе с ним. */
  connected(tab: HeldTab): void {
    for (const cast of this.casts.values()) if (cast.tab === tab) cast.tab = null

    this.sync()
  }

  /** Страница вкладки сменила адрес или заголовок. */
  titled(profileKey: string, info: TabInfo): void {
    const key = tabKey(profileKey, info.tabId)
    const holder = this.sessions?.holderOf(key)

    if (!holder) return void this.titles.delete(key)
    this.titles.set(key, info.title)
    this.changed(holder.id)
  }

  /**
   * Кадр трансляции. «Дальше» Chrome получает не чаще, чем просят смотрящие: столько кадров он и
   * пришлёт. Кадр другого размера, пришедший, пока модель снимает страницу, - её снимок: под него
   * Chrome на миг меняет размер окна страницы, и окошко дёрнулось бы.
   */
  frame(profileKey: string, tabId: number, params: unknown): void {
    const key = tabKey(profileKey, tabId)
    const cast = [...this.casts.values()].find((one) => one.tab?.key === key)
    const frame = parseCastFrame(params)

    if (!cast?.tab || !frame) return

    this.goOn(cast, cast.tab, frame.ack)

    if (cast.tab.shooting && cast.size !== frame.size) {
      if (cast.size === null) this.retry(cast)

      return
    }

    cast.size = frame.size

    if (cast.last?.equals(frame.jpeg)) return

    cast.last = frame.jpeg
    for (const { take } of cast.takers) take({ jpeg: frame.jpeg, pointer: null })
  }

  private changed(conversationId: string): void {
    for (const listener of this.listeners) listener(conversationId)
  }

  /** Вкладка, в которой разговор работает сейчас. */
  private workingTab(conversationId: string): HeldTab | null {
    const session = this.sessions?.get(conversationId)
    const tab = session?.current ? session.tabs.get(session.current) : null

    return tab && isLive(tab) ? tab : null
  }

  /** Показывать ту вкладку, где идёт работа; прежняя ещё живёт и только что работала - подождать. */
  private follow(conversationId: string, cast: Cast): void {
    const next = this.workingTab(conversationId)
    const { tab } = cast

    cast.cancelSwitch?.()
    cast.cancelSwitch = null

    if (next === tab) return

    const isKept = tab && isLive(tab) && this.sessions?.get(conversationId)?.tabs.has(tab.key)
    const quiet = tab ? this.now() - tab.lastUsed : Infinity

    // Новая вкладка уже текущая, а отладчика в ней ещё нет: прежняя пусть стоит.
    if (!next && isKept) return

    if (next && isKept && quiet < SWITCH_QUIET_MS) {
      cast.cancelSwitch = this.timer(() => this.sync(), SWITCH_QUIET_MS - quiet)

      return
    }

    this.halt(cast)
    if (next) this.start(cast, next)
  }

  private start(cast: Cast, tab: HeldTab): void {
    const { hub } = this
    const width = Math.max(...[...cast.takers].map(({ wish }) => wish.width))

    cast.tab = tab
    cast.size = null
    cast.last = null

    // Вторая startScreencast без остановки Chrome не начинает заново: кадра стоящей страницы не будет.
    void hub
      ?.request(tab.profileKey, 'cdp', this.command(tab, 'Page.stopScreencast'))
      .catch(() => undefined)
    void hub
      ?.request(
        tab.profileKey,
        'cdp',
        this.command(tab, 'Page.startScreencast', {
          format: 'jpeg',
          quality: CAST_QUALITY,
          maxWidth: width,
          maxHeight: width,
          everyNthFrame: 1,
        }),
      )
      .catch(() => undefined)

    if (this.titles.has(tab.key)) return

    void hub
      ?.request(tab.profileKey, 'tabs.get', { tabId: tab.tabId })
      .then((info) => info && this.titled(tab.profileKey, info))
      .catch(() => undefined)
  }

  private halt(cast: Cast): void {
    const { tab } = cast

    cast.cancelSwitch?.()
    cast.cancelRetry?.()
    cast.cancelSwitch = null
    cast.cancelRetry = null
    cast.tab = null

    // Отладчик уже снят - трансляция ушла вместе с ним.
    if (!tab || !isLive(tab)) return

    void this.hub
      ?.request(tab.profileKey, 'cdp', this.command(tab, 'Page.stopScreencast'))
      .catch(() => undefined)
  }

  private retry(cast: Cast): void {
    cast.cancelRetry ??= this.timer(() => {
      cast.cancelRetry = null

      if (cast.tab && cast.size === null) this.start(cast, cast.tab)
    }, RETRY_MS)
  }

  private goOn(cast: Cast, tab: HeldTab, ack: number): void {
    const gap = Math.min(...[...cast.takers].map(({ wish }) => wish.gapMs()))
    const now = this.now()
    const at = Math.max(now, cast.ackAt + gap)
    const send = () =>
      void this.hub
        ?.request(
          tab.profileKey,
          'cdp',
          this.command(tab, 'Page.screencastFrameAck', { sessionId: ack }),
        )
        .catch(() => undefined)

    cast.ackAt = at

    if (at === now) send()
    else this.timer(send, at - now)
  }

  private command(tab: HeldTab, method: string, params: Record<string, unknown> = {}) {
    return { tabId: tab.tabId, method, params }
  }
}

/** Идёт ли во вкладке работа: отладчик подключён и профиль Chrome на связи. */
const isLive = (tab: HeldTab): boolean => tab.attached && !tab.offline

const hostOf = (url: string): string => {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return ''
  }
}
