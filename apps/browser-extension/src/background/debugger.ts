import type { FrameTarget, EventMessage } from '@agentic-workstation/browser-protocol/protocol'

import { ChildTargets } from './child-targets'
import { MethodError } from './method-error'
import {
  blockedUrlOf,
  blockingFrameOf,
  isAccessRefusal,
  isSrcdocWithTail,
  stripSrcdocTails,
  restoreSrcdocTails,
} from './srcdoc-frames'

/** Версия протокола CDP для chrome.debugger. */
const PROTOCOL_VERSION = '1.3'

/**
 * Подключаться к фреймам других процессов (cross-origin iframe) самим: только к фреймам, без
 * паузы на старте, сессиями в том же подключении (flatten - так команды в них идут через
 * chrome.debugger с sessionId, Chrome 125+).
 */
const AUTO_ATTACH = {
  autoAttach: true,
  waitForDebuggerOnStart: false,
  flatten: true,
  filter: [{ type: 'iframe' }],
}

/** Отказ CDP «такой сессии нет»: фрейм ушёл между вопросом и командой. */
const NO_SESSION = /session with given id|no session/i

/**
 * Сколько раз снять хвост кадра about:srcdoc и повторить вызов отладчика: кадр мог дописать его
 * снова или появиться новый - между снятием и вызовом.
 */
const SRCDOC_ATTEMPTS = 3

/** Сколько страница готовится к закрытию вкладки: живой хватает десятка миллисекунд. */
const CLOSE_WAIT_MS = 1_000

/**
 * Страница просит файл, а окно выбора Chrome придержал: IDE сама положит туда проверенный (ADR 0302).
 * Единственное событие, которое нужно и из фреймов других процессов: форма с файлом бывает в iframe.
 */
const FILE_CHOOSER = 'Page.fileChooserOpened'

/**
 * События CDP, которые нужны IDE: консоль (инструмент console), загрузка страницы (ожидание
 * после перехода), диалоги alert/confirm (иначе страница встанет) и кадры живой картинки (ADR 0310) -
 * Chrome шлёт их, только пока IDE сама попросила трансляцию. Остальное - не пересылать.
 */
const FORWARDED = new Set([
  'Runtime.consoleAPICalled',
  'Runtime.exceptionThrown',
  'Log.entryAdded',
  'Page.loadEventFired',
  'Page.frameNavigated',
  'Page.javascriptDialogOpening',
  'Page.screencastFrame',
  FILE_CHOOSER,
])

/**
 * Отладчик во вкладках агента (решение владельца: CDP через chrome.debugger). Подключается
 * по запросу IDE и отключается ею же - на время работы, чтобы плашка Chrome «расширение
 * отлаживает браузер» была видна только тогда.
 */
export class Debuggers {
  private readonly attached = new Set<number>()
  private readonly children = new ChildTargets()
  /** Вкладки, где сняты хвосты кадров about:srcdoc: отладчик уходит - они возвращаются. */
  private readonly stripped = new Set<number>()
  /** Вкладки, которые сейчас закроют (readyToClose). */
  private readonly closing = new Set<number>()
  /** Подключения к вложенным фреймам, ещё не ответившие: attach ждёт их по вкладке. */
  private readonly nested = new Map<number, Set<Promise<void>>>()

  constructor(
    private readonly emit: (event: EventMessage) => void,
    /** Отладчик снят без IDE: вкладку закрыли, человек нажал «Отмена» в плашке Chrome. */
    private readonly detached: (tabId: number) => void,
  ) {
    chrome.debugger.onEvent.addListener((source, method, params) => {
      const { tabId, sessionId } = source

      if (tabId === undefined) return

      if (method.startsWith('Target.')) {
        this.targetEvent(tabId, sessionId ?? null, method, params)

        return
      }

      if (method === 'Page.javascriptDialogOpening' && this.closing.has(tabId)) {
        void chrome.debugger
          .sendCommand({ tabId }, 'Page.handleJavaScriptDialog', { accept: true })
          .catch(() => undefined)

        return
      }

      if (sessionId !== undefined && method === FILE_CHOOSER) {
        const frame = this.children.frameOf(tabId, sessionId)

        if (frame)
          this.emit({ type: 'event', name: 'cdp-event', data: { tabId, method, params, frame } })

        return
      }

      // Остальные события фреймов других процессов IDE не нужны: консоль, загрузка и диалоги - главного.
      if (sessionId === undefined && FORWARDED.has(method)) {
        this.emit({ type: 'event', name: 'cdp-event', data: { tabId, method, params } })
      }
    })
    chrome.debugger.onDetach.addListener((source, reason) => {
      if (source.tabId !== undefined) this.closing.delete(source.tabId)
      if (source.tabId === undefined || !this.attached.delete(source.tabId)) return

      this.children.forget(source.tabId)
      void this.giveBackTails(source.tabId)
      this.detached(source.tabId)
      this.emit({ type: 'event', name: 'debugger-detached', data: { tabId: source.tabId, reason } })
    })
  }

  isAttached(tabId: number): boolean {
    return this.attached.has(tabId)
  }

  get count(): number {
    return this.attached.size
  }

  async attach(tabId: number): Promise<null> {
    if (this.attached.has(tabId)) return null

    let again = false

    try {
      await this.unblocked(tabId, () => chrome.debugger.attach({ tabId }, PROTOCOL_VERSION))
    } catch (error) {
      // Уже подключены (сервис-воркер перезапустился и забыл) - значит, можно работать.
      if (!/already attached/i.test(String(error))) {
        // Кадр снят, а вкладку закрыло другое: хвосты - обратно, отладчик сюда так и не пришёл.
        await this.giveBackTails(tabId)

        throw await refusal(tabId, 'attach-failed', "Can't control this tab", error)
      }

      again = true
    }

    this.attached.add(tabId)
    await this.watchFrames(tabId, again)

    return null
  }

  async detach(tabId: number): Promise<null> {
    this.attached.delete(tabId)
    this.children.forget(tabId)
    await chrome.debugger.detach({ tabId }).catch(() => undefined)
    await this.giveBackTails(tabId)

    return null
  }

  /**
   * Вкладку агента сейчас закроют. Страница, где он что-то набрал, спросила бы «Покинуть сайт?»:
   * вкладка осталась бы открытой, да ещё и вышла бы на передний план. Отвечает за агента отладчик;
   * его нет - подключается, только если странице есть о чём спросить: Chrome не показывает вопрос,
   * пока на странице не нажимали и не печатали. Зависшая страница не отвечает вовсе, поэтому ждать её
   * дольше CLOSE_WAIT_MS нельзя: закрыть её Chrome может и без неё.
   */
  readyToClose(tabId: number): Promise<void> {
    return Promise.race([
      this.answerForPage(tabId),
      new Promise<void>((resolve) => setTimeout(resolve, CLOSE_WAIT_MS)),
    ])
  }

  private async answerForPage(tabId: number): Promise<void> {
    if (!this.attached.has(tabId) && !(await wasTouched(tabId))) return

    this.closing.add(tabId)

    try {
      await this.attach(tabId)
      await chrome.debugger.sendCommand({ tabId }, 'Page.enable')
    } catch {
      // Отладчик не пускают - закрывать всё равно надо: спросит страница - ответит человек.
      this.closing.delete(tabId)
    }
  }

  /** Фреймы других процессов вкладки, к которым подключён отладчик. */
  frames(tabId: number): { frames: FrameTarget[] } {
    this.assertAttached(tabId)

    return { frames: this.children.list(tabId) }
  }

  async detachAll(): Promise<void> {
    await Promise.allSettled([...this.attached].map((tabId) => this.detach(tabId)))
  }

  /**
   * Команда CDP во вкладку или, с frame, в сессию её фрейма другого процесса. Фрейма уже нет -
   * отказ no-frame: IDE скажет модели взять новый снимок, а не покажет текст протокола.
   */
  async send(
    tabId: number,
    method: string,
    params: Record<string, unknown>,
    frame?: string,
  ): Promise<unknown> {
    this.assertAttached(tabId)

    const sessionId = frame === undefined ? undefined : this.children.sessionOf(tabId, frame)

    if (frame !== undefined && !sessionId) throw noFrame(frame)

    try {
      return (
        (await this.unblocked(tabId, () =>
          chrome.debugger.sendCommand(sessionId ? { tabId, sessionId } : { tabId }, method, params),
        )) ?? null
      )
    } catch (error) {
      if (frame !== undefined && NO_SESSION.test(errorText(error))) throw noFrame(frame)

      throw await refusal(tabId, 'cdp', method, error)
    }
  }

  /**
   * Вызов отладчика, который Chrome не отклонит из-за кадра about:srcdoc с хвостом: отказал из-за
   * такого - хвосты снимаются, вызов повторяется (srcdoc-frames.ts). Снять нечего или не вышло -
   * отказ Chrome как есть.
   */
  private async unblocked<T>(tabId: number, run: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await run()
      } catch (error) {
        const url = blockedUrlOf(errorText(error))

        if (attempt >= SRCDOC_ATTEMPTS || url === null || !isSrcdocWithTail(url)) throw error

        if (!(await stripSrcdocTails(tabId))) throw error

        this.stripped.add(tabId)
      }
    }
  }

  /** Отладчик ушёл из вкладки - снятые хвосты кадров возвращаются на место. */
  private async giveBackTails(tabId: number): Promise<void> {
    if (!this.stripped.delete(tabId)) return

    await restoreSrcdocTails(tabId)
  }

  private assertAttached(tabId: number): void {
    if (!this.attached.has(tabId)) {
      throw new MethodError('not-attached', 'The agent is not attached to this tab.')
    }
  }

  /**
   * Фреймы других процессов: Chrome подключает к ним сессии сам и сообщает о каждой, в том
   * числе о тех, что уже есть, - раньше ответа на эту команду. Подключение, пережившее
   * сервис-воркер, сначала выключается: реестр сессий пропал вместе с прежним воркером, а
   * повторное включение о старых сессиях не сообщило бы.
   */
  private async watchFrames(tabId: number, again: boolean): Promise<void> {
    if (again) {
      await chrome.debugger
        .sendCommand({ tabId }, 'Target.setAutoAttach', { ...AUTO_ATTACH, autoAttach: false })
        .catch(() => undefined)
    }

    await this.autoAttach({ tabId })

    // Вложенные фреймы сообщают о себе сессиям родителей уже после этого ответа: снимок сразу
    // после подключения их бы не увидел. О внуках Chrome сообщает раньше ответа ребёнку.
    for (let jobs = this.nested.get(tabId); jobs?.size; jobs = this.nested.get(tabId)) {
      await Promise.all([...jobs])
    }
  }

  /** Без фреймов вкладка всё равно работает: главный фрейм снимается и нажимается как раньше. */
  private async autoAttach(target: chrome.debugger.DebuggerSession): Promise<void> {
    const { tabId } = target

    if (tabId === undefined) return

    await this.unblocked(tabId, () =>
      chrome.debugger.sendCommand(target, 'Target.setAutoAttach', AUTO_ATTACH),
    ).catch(() => undefined)
  }

  private track(tabId: number, job: Promise<void>): void {
    const jobs = this.nested.get(tabId) ?? new Set<Promise<void>>()
    const done = job.finally(() => {
      jobs.delete(done)

      if (!jobs.size) this.nested.delete(tabId)
    })

    jobs.add(done)
    this.nested.set(tabId, jobs)
  }

  private targetEvent(tabId: number, parent: string | null, method: string, params: unknown) {
    if (method === 'Target.attachedToTarget') {
      const sessionId = this.children.attached(tabId, parent, params)

      // О вложенном фрейме другого процесса Chrome сообщает только сессии его родителя.
      if (sessionId) this.track(tabId, this.autoAttach({ tabId, sessionId }))
    } else if (method === 'Target.detachedFromTarget') {
      this.children.detached(tabId, params)
    } else if (method === 'Target.targetInfoChanged') {
      this.children.changed(tabId, params)
    }
  }
}

/** Нажимали или печатали ли на странице хоть в одном кадре - рукой агента тоже. */
const wasTouched = (tabId: number): Promise<boolean> =>
  chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      func: () => navigator.userActivation.hasBeenActive,
    })
    .then(
      (frames) => frames.some(({ result }) => result === true),
      () => false,
    )

const noFrame = (frame: string) =>
  new MethodError('no-frame', `The frame ${frame} is gone from this tab.`)

/**
 * Отказ Chrome - ответом IDE. Вкладку закрыл кадр, а не её страница (кадр другого расширения,
 * about:srcdoc, который не дал снять хвост), - свой код blocked-frame: страница сама по себе
 * доступна, и IDE не отпускает вкладку, как отпустила бы chrome://.
 */
const refusal = async (
  tabId: number,
  code: 'attach-failed' | 'cdp',
  what: string,
  error: unknown,
): Promise<MethodError> => {
  const text = errorText(error)

  // Обычная ошибка команды (узла нет, фрейм ушёл) - без вопроса о вкладке.
  if (!isAccessRefusal(text)) return new MethodError(code, `${what}: ${text}`)

  const tabUrl = await chrome.tabs.get(tabId).then(
    (tab) => tab.url ?? tab.pendingUrl ?? '',
    () => '',
  )
  const frame = blockingFrameOf(text, tabUrl)

  return frame === null
    ? new MethodError(code, `${what}: ${text}`)
    : new MethodError(
        'blocked-frame',
        `${what}: Chrome refuses the agent in this whole tab because of a frame inside the page (${frame}). ${text}`,
      )
}

export const errorText = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error)

  // chrome.debugger отдаёт ошибку CDP строкой JSON: {"code":-32000,"message":"…"}.
  try {
    const parsed = JSON.parse(text) as { message?: unknown }

    return typeof parsed.message === 'string' ? parsed.message : text
  } catch {
    return text
  }
}
