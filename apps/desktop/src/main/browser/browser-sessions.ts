import type { SessionSummary } from '@agentic-workstation/browser-protocol/protocol'

import type { DraftBook } from '../send-gate/send-drafts'
import type { ConsoleEntry } from './console-log'
import type { Point } from './human-motion'
import type { FileChooser } from './page-files'
import type { PagePicture } from './page-point'
import type { PageLines, AttachedFile } from './page-send'
import { RefBook, newRefNumbers } from './ref-book'
import type { RefNumbers } from './ref-book'
import type { SiteCare } from './site-pace'

/** Вкладка, которую держит сессия агента. */
export type HeldTab = {
  key: string
  profileKey: string
  tabId: number
  /** Открыл агент (закроется с концом хода) или взял у человека по ссылке (отпустится). */
  owned: boolean
  /**
   * Группа, в которой агент открыл вкладку; у взятой - -1. Вкладку, которую человек вытащил
   * из группы, IDE не закрывает: человек оставил её себе.
   */
  groupId: number
  /**
   * Агент оставил вкладку человеку (leave_open): now - в этом ходу, before - ход уже кончился.
   * Работа в ней следующим ходом снимает отметку, а в том же ходу - нет: агент, проверивший
   * оставленную форму снимком, иначе закрыл бы её сам (ADR 0273).
   */
  left: 'now' | 'before' | null
  /**
   * Отладчик подключён сейчас: в конце работы разговора и после минуты простоя он отключается,
   * вкладка остаётся (tab-rest.ts).
   */
  attached: boolean
  /**
   * Рамка и курсор агента стоят в странице. Отдельно от attached: отладчик снимают и без нас
   * (Chrome при уходе на свою страницу, переподключение расширения), а рамка остаётся, пока её
   * не снимет IDE.
   */
  framed: boolean
  /**
   * Профиль Chrome отключился (расширение перезагрузилось, Chrome перезапускается, host
   * упал): вкладка помнится, пока профиль не вернётся и не скажет, жива ли она.
   */
  offline: boolean
  /** Последний известный адрес: сменился - ссылки снимка сверяются с документом (RefBook.doubt). */
  url: string
  /**
   * Метка запуска Chrome, когда вкладку взяли: после перезапуска браузера id вкладок раздаются
   * заново, и вкладка с прежней меткой - уже не наша, даже если такой id снова есть.
   */
  launch: string
  /** Ссылки на элементы документа (e12, f2e7) и снимки, которые модель получила (ADR 0301). */
  refs: RefBook
  /** Последняя картинка страницы: в её пикселях модель называет точки (page-point.ts). */
  picture?: PagePicture | undefined
  /** Числа, которые скрипт модели прочёл о местах на странице: это не пиксели картинки. */
  scriptNumbers?: ScriptNumbers | undefined
  /** Где мышь агента в окне вкладки; null - ещё не двигали: путь начнётся с середины окна. */
  pointer: Point | null
  console: ConsoleEntry[]
  lastUsed: number
  /** Темп руки на сайте вкладки (site-pace.ts): решён и когда; ещё не решали - нет. */
  care?: SiteCare | undefined
  /** Мир скриптов IDE в документе вкладки (page-settle.ts); документ сменился - создаётся заново. */
  world?: number | undefined
  /** Текст страницы, какой модель видела на последнем снимке или картинке (ADR 0240). */
  seen?: PageLines | undefined
  /** Черновики сообщений людям: переписка, какой модель её прочла до набора (ADR 0240, 0255). */
  drafts?: DraftBook | undefined
  /**
   * Проект разговора прикладывает только проверенные файлы (ADR 0302): окно выбора файла в этой
   * вкладке Chrome придерживает и сообщает о просьбе страницы (page-files.ts).
   */
  guardsFiles?: boolean | undefined
  /** Chrome уже придерживает окно выбора в главной сессии; отладчик подключили заново - нет. */
  holdsChooser?: boolean | undefined
  /** Страница просит файл: окно выбора не открылось, ответит upload. */
  chooser?: FileChooser | undefined
  /** upload сам нажал кнопку и ждёт просьбы: говорить о ней модели незачем. */
  awaitsChooser?: boolean | undefined
  /** Сколько вводов секрета идёт прямо сейчас и в какие поля их вводили (secret-fields.ts). */
  secretTyping?: number
  secretRefs?: Set<string>
  /** Сколько снимков страницы идёт сейчас: их кадры в живую картинку не попадают (browser-live.ts). */
  shooting?: number
  /** Файлы, положенные в поле загрузки с начала черновика, - путь и версия (ADR 0240). */
  attachedFiles?: AttachedFile[] | undefined
}

/** Места на странице из ответов evaluate; isFresh - картинки страницы после них ещё не было. */
export type ScriptNumbers = { values: number[]; isFresh: boolean }

/**
 * Сессия браузера одного разговора (ADR 0040): свои вкладки в общей группе (ADR 0273). Ключ -
 * разговор (вкладка панели, сессия сценария), а не процесс: процесс разговора сменяется
 * (перезапуск ради коннекторов, другой аккаунт, сон), а работа в браузере продолжается. Два
 * разговора делят группу, но не вкладки.
 */
export type BrowserSession = {
  id: string
  /** Чья сессия - строкой окна расширения, рядом с её Stop. */
  title: string
  /** Профиль Chrome, где сессия открывала вкладки последней: следующая - там же. */
  profileKey: string | null
  tabs: Map<string, HeldTab>
  /** Вкладка по умолчанию для инструментов без явной вкладки - последняя взятая или открытая. */
  current: string | null
  /**
   * Что сказать модели вместе со следующим ответом: страница не дала уйти, Chrome забрал
   * вкладку у отладчика. В отличие от отказа после Stop, вызов при этом выполняется.
   */
  notes: string[]
  /** Адреса вкладок, закрытых с концом прошлого хода: модель, вернувшись к ним, узнает, где они. */
  closed: string[]
}

/** Что сделать с вкладками кончившейся сессии. */
export type SessionEnd = { owned: HeldTab[]; taken: HeldTab[] }

export const tabKey = (profileKey: string, tabId: number): string => `${profileKey}/${tabId}`

/**
 * Вкладка сессии для действия: названная (номер и, если сказан, профиль) или текущая сессии;
 * сессия её не держит - null.
 */
export const heldTabOf = (
  session: BrowserSession,
  wanted: { tabId: number; profileKey: string | null } | undefined,
): HeldTab | null => {
  if (!wanted) return session.current ? (session.tabs.get(session.current) ?? null) : null

  return (
    [...session.tabs.values()].find(
      (tab) =>
        tab.tabId === wanted.tabId && (!wanted.profileKey || tab.profileKey === wanted.profileKey),
    ) ?? null
  )
}

/**
 * Реестр сессий браузера: кто какую вкладку держит. Чистый - без связи с Chrome; связью
 * занимается BrowserAgent.
 */
export class BrowserSessions {
  private readonly sessions = new Map<string, BrowserSession>()
  /**
   * Счётчики ссылок и снимков по разговорам. Переживают сессию (finish, конец хода): номер из
   * прошлого хода не должен совпасть с номером в новой вкладке.
   */
  private readonly numbers = new Map<string, RefNumbers>()
  /**
   * Общая группа ИИ в каждом профиле, какой её видели последней (ADR 0273). Расширение находит её
   * само; id нужен прежней его сборке, которая кладёт вкладку, куда скажут.
   */
  private readonly groups = new Map<string, number>()

  get(id: string): BrowserSession | null {
    return this.sessions.get(id) ?? null
  }

  all(): BrowserSession[] {
    return [...this.sessions.values()]
  }

  /**
   * Сессия разговора. Такое имя уже у живой сессии (два разговора в одном проекте) - с номером: в
   * окне расширения у каждой свой Stop, и строки должны различаться. В имя группы оно не идёт.
   */
  ensure(id: string, title: string): BrowserSession {
    const existing = this.sessions.get(id)

    if (existing) return existing

    const taken = new Set(this.all().map((session) => session.title))
    let unique = title

    for (let index = 2; taken.has(unique); index += 1) unique = `${title} ${index}`

    const session: BrowserSession = {
      id,
      title: unique,
      profileKey: null,
      tabs: new Map(),
      current: null,
      notes: [],
      closed: [],
    }

    this.sessions.set(id, session)

    return session
  }

  /** Какая сессия держит вкладку. */
  holderOf(key: string): BrowserSession | null {
    return this.all().find((session) => session.tabs.has(key)) ?? null
  }

  /**
   * Взять вкладку в сессию; она становится текущей. Вкладку другой сессии не отнять - вернётся
   * null: два разговора в одной вкладке мешали бы друг другу.
   */
  hold(session: BrowserSession, profileKey: string, tabId: number, owned: boolean, now: number) {
    const key = tabKey(profileKey, tabId)
    const holder = this.holderOf(key)

    if (holder && holder !== session) return null

    const tab: HeldTab = session.tabs.get(key) ?? {
      key,
      profileKey,
      tabId,
      owned,
      groupId: -1,
      left: null,
      attached: false,
      framed: false,
      offline: false,
      url: '',
      launch: '',
      refs: new RefBook(this.numbersOf(session.id)),
      pointer: null,
      console: [],
      lastUsed: now,
    }

    session.tabs.set(key, tab)
    session.current = key

    return tab
  }

  private numbersOf(sessionId: string): RefNumbers {
    const known = this.numbers.get(sessionId) ?? newRefNumbers()

    this.numbers.set(sessionId, known)

    return known
  }

  /** История разговора сжата: снимков его вкладок у модели больше нет, следующий - полный. */
  forgetSnapshots(sessionId: string): void {
    for (const tab of this.sessions.get(sessionId)?.tabs.values() ?? []) tab.refs.forgetSnapshots()
  }

  /** Отпустить вкладку: текущей становится последняя оставшаяся. */
  drop(session: BrowserSession, key: string): HeldTab | null {
    const tab = session.tabs.get(key) ?? null

    session.tabs.delete(key)

    if (session.current === key) session.current = [...session.tabs.keys()].at(-1) ?? null

    return tab
  }

  /** Вкладку закрыли не мы: убрать её из сессии, которая её держала. */
  tabClosed(profileKey: string, tabId: number): { session: BrowserSession; tab: HeldTab } | null {
    const key = tabKey(profileKey, tabId)
    const session = this.holderOf(key)
    const tab = session && this.drop(session, key)

    return session && tab ? { session, tab } : null
  }

  groupIn(profileKey: string): number | null {
    return this.groups.get(profileKey) ?? null
  }

  /** Где сейчас общая группа профиля; null - её нет. */
  groupSeen(profileKey: string, groupId: number | null): void {
    if (groupId === null) this.groups.delete(profileKey)
    else this.groups.set(profileKey, groupId)
  }

  /**
   * Группы больше нет: её закрыл человек или ушла последняя вкладка. Она одна на все сессии, и
   * следующая вкладка любой из них заводит новую, а не ищет закрытую.
   */
  groupClosed(profileKey: string, groupId: number): void {
    if (this.groups.get(profileKey) === groupId) this.groups.delete(profileKey)
  }

  /** Вкладки профиля у всех сессий - с сессией, которая держит каждую. */
  heldIn(profileKey: string): { session: BrowserSession; tab: HeldTab }[] {
    return this.all().flatMap((session) =>
      [...session.tabs.values()]
        .filter((tab) => tab.profileKey === profileKey)
        .map((tab) => ({ session, tab })),
    )
  }

  /**
   * Профиль Chrome отключился: его вкладки не забываются (иначе группа агента осталась бы в
   * Chrome навсегда), а ждут возвращения профиля - отладчик с них уже снят.
   */
  profileOffline(profileKey: string): HeldTab[] {
    const tabs = this.heldIn(profileKey).map(({ tab }) => tab)

    for (const tab of tabs) {
      tab.offline = true
      tab.attached = false
    }

    return tabs
  }

  /** Текущей стала другая вкладка сессии (последняя), а не эта: этой пользоваться нельзя. */
  moveCurrentFrom(session: BrowserSession, key: string): void {
    if (session.current !== key) return

    session.current = [...session.tabs.keys()].filter((item) => item !== key).at(-1) ?? null
  }

  /**
   * Сессия кончилась: её вкладки - какие закрыть (открыл агент) и какие отпустить. keepLeft -
   * оставленные человеку остаются, и сессия с ними: разговор ещё может к ним вернуться.
   */
  end(id: string, keepLeft = false): SessionEnd | null {
    const session = this.sessions.get(id)

    if (!session) return null

    const tabs = [...session.tabs.values()].filter((tab) => !(keepLeft && tab.left))

    for (const tab of tabs) this.drop(session, tab.key)

    if (!session.tabs.size) this.sessions.delete(id)

    return { owned: tabs.filter((tab) => tab.owned), taken: tabs.filter((tab) => !tab.owned) }
  }

  /**
   * Ход кончился (ADR 0273): вкладки, которые агент открыл и не оставил человеку, уходят из
   * сессии. Взятые у человека и оставленные ему остаются.
   */
  endTurn(id: string): HeldTab[] {
    const session = this.sessions.get(id)

    if (!session) return []

    const own = [...session.tabs.values()].filter((tab) => tab.owned)
    const done = own.filter((tab) => !tab.left)

    for (const tab of own) if (tab.left) tab.left = 'before'
    for (const tab of done) this.drop(session, tab.key)

    if (done.length) session.closed = done.map((tab) => tab.url).filter(Boolean)

    return done
  }

  /** Сессии для окна расширения одного профиля: чьи они и их вкладки в этом профиле. */
  summaries(profileKey: string): SessionSummary[] {
    return this.all().flatMap((session) => {
      const tabIds = [...session.tabs.values()]
        .filter((tab) => tab.profileKey === profileKey)
        .map((tab) => tab.tabId)

      return tabIds.length ? [{ id: session.id, title: session.title, tabIds }] : []
    })
  }
}
