import { settleEnd } from '../computer/screen-settle'
import type { SettleEnd, SettlePlan } from '../computer/screen-settle'
import { BrowserError } from './browser-error'
import type { Page } from './page'

/**
 * Когда страница успокоилась (ADR 0216): вместо слепой паузы - перемены DOM, пока они идут. Счёт
 * ведёт наблюдатель (MutationObserver) в своём изолированном мире скриптов IDE: странице он не
 * виден, глобальных имён в ней не оставляет. Опрос - из IDE: таймеры фоновой вкладки Chrome
 * замедляет до раза в секунду, а вкладка агента почти всегда фоновая.
 */

/** После действия: страница отвечает за десятки миллисекунд, подгрузка данных - дольше. */
export const PAGE_AFTER_ACTION: SettlePlan = { capMs: 2000, quietMs: 250, idleMs: 250 }

/**
 * Модель попросила подождать: ждём перемены и тишины после неё, не дольше waitMs. Тишина короче,
 * чем у экрана: перемены DOM точнее кадров (анимации и полосы прогресса на стилях не считаются),
 * и после подгрузки данных страница обычно молчит сразу. Живой прогон 2026-12-02: данные пришли
 * через 0,9 с, а тишина в 2 с растянула ответ до 2,7 с.
 */
export const pageWaitPlan = (waitMs: number): SettlePlan => ({
  capMs: waitMs,
  quietMs: Math.min(1000, Math.max(400, Math.round(waitMs * 0.1))),
  idleMs: null,
})

/** Имя мира скриптов IDE в странице. */
const WORLD = 'agentic-workstation-settle'

const POLL_MS = 80

/** Столько перемен за опрос - ещё мелочь: часы на странице, мигание значка. */
const NOISE_RECORDS = 2

/**
 * Поставить наблюдателя, если его нет, и ответить счётом перемен. style не считается: так
 * анимации на скриптах двигают элементы каждый кадр, и страница не успокоилась бы никогда.
 */
const COUNT = `(() => {
  const state = (globalThis.__settle ??= { count: 0, observer: null });
  if (!state.observer) {
    state.observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type !== 'attributes' || record.attributeName !== 'style') state.count += 1;
      }
    });
    state.observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  }
  return state.count;
})()`

const STOP = `(() => { globalThis.__settle?.observer?.disconnect(); delete globalThis.__settle; return true })()`

/** Документ сменился: прежнего мира скриптов больше нет. */
const isGone = (error: unknown): boolean =>
  error instanceof BrowserError &&
  error.code === 'cdp' &&
  /context was destroyed|cannot find (default )?(execution )?context|inspected target navigated|uniqueContextId/i.test(
    error.message,
  )

const isStop = (error: unknown): boolean =>
  error instanceof BrowserError && (error.code === 'stopped' || error.code === 'aborted')

/**
 * Чем кончилось: end, через сколько мс и была ли перемена; isBlind - страница не дала считать
 * перемены (свой адрес Chrome, страница без скриптов).
 */
export type PageSettle = { end: SettleEnd; ms: number; hasChanged: boolean; isBlind: boolean }

const seconds = (ms: number) => (Math.round(ms / 100) / 10).toString()

/** Чем кончилось ожидание по просьбе модели: она узнаёт, что ответ пришёл раньше и почему. */
export const waitedText = (settled: PageSettle, waitMs: number): string => {
  if (settled.isBlind) return `Waited ${seconds(waitMs)} s.`

  if (settled.end === 'settled') {
    return `The page changed and settled after ${seconds(settled.ms)} s (you asked to wait up to ${seconds(waitMs)} s).`
  }

  return settled.hasChanged
    ? `Waited ${seconds(waitMs)} s; the page was still changing.`
    : `Waited ${seconds(waitMs)} s; nothing changed on the page.`
}

/**
 * Наблюдение за страницей одного вызова: start - до действия (перемена, которую действие сделало
 * сразу, тоже перемена), settle - после.
 */
export class PageWatch {
  private previous: number | null = null

  private constructor(private readonly page: Page) {}

  /** Начать считать перемены. Страница не даёт (нет скриптов, свой адрес Chrome) - watch без счёта. */
  static async start(page: Page): Promise<PageWatch> {
    const watch = new PageWatch(page)
    const count = await watch.count()

    watch.previous = typeof count === 'number' ? count : null

    return watch
  }

  /**
   * Ждать, пока страница поменяется и затихнет (план - как у экрана, screen-settle.ts). Переход на
   * другой документ - перемена: ждём его загрузки и смотрим дальше уже на новом.
   */
  async settle(plan: SettlePlan): Promise<PageSettle> {
    const started = Date.now()
    let lastChangeAt: number | null = null

    for (;;) {
      const at = Date.now() - started
      const count = await this.count()

      if (count === 'gone') {
        lastChangeAt = at
        this.previous = null
        await this.page.waitForLoad(Math.max(0, Math.min(1000, plan.capMs - at)))
      } else if (count === null) {
        // Считать нечем: после действия ждать вслепую незачем, а просьбу модели - выполнить.
        if (plan.idleMs === null) await this.page.motion.sleep(plan.capMs - at, this.page.signal)

        return { end: 'cap', ms: Date.now() - started, hasChanged: false, isBlind: true }
      } else {
        if (this.previous !== null && count - this.previous > NOISE_RECORDS) lastChangeAt = at

        this.previous = count
      }

      const now = Date.now() - started
      const end = settleEnd(plan, lastChangeAt, now)

      if (end) {
        await this.stop()

        return { end, ms: now, hasChanged: lastChangeAt !== null, isBlind: false }
      }

      await this.page.motion.sleep(POLL_MS, this.page.signal)
    }
  }

  /** Счёт перемен; документ сменился - gone; страница не даёт считать - null. */
  private async count(): Promise<number | 'gone' | null> {
    try {
      // Мир скриптов помнит вкладка: новый на каждый вызов копился бы в долгой странице.
      const context = (this.page.tab.world ??= await this.world())
      const answer = await this.page.cdp<{ result?: { value?: unknown } }>('Runtime.evaluate', {
        expression: COUNT,
        contextId: context,
        returnByValue: true,
        silent: true,
      })
      const value = answer.result?.value

      return typeof value === 'number' ? value : null
    } catch (error) {
      if (isStop(error)) throw error

      this.page.tab.world = undefined

      return isGone(error) ? 'gone' : null
    }
  }

  /** Мир скриптов IDE в главном фрейме вкладки. */
  private async world(): Promise<number> {
    const tree = await this.page.cdp<{ frameTree?: { frame?: { id?: string } } }>(
      'Page.getFrameTree',
    )
    const frameId = tree.frameTree?.frame?.id

    if (!frameId) throw new BrowserError('cdp', 'No main frame.')

    const world = await this.page.cdp<{ executionContextId?: number }>('Page.createIsolatedWorld', {
      frameId,
      worldName: WORLD,
    })

    if (typeof world.executionContextId !== 'number') throw new BrowserError('cdp', 'No world.')

    return world.executionContextId
  }

  /** Наблюдатель больше не нужен: странице - ни одной лишней работы между вызовами. */
  private async stop(): Promise<void> {
    const context = this.page.tab.world

    if (context === undefined) return

    await this.page
      .cdp('Runtime.evaluate', { expression: STOP, contextId: context, silent: true })
      .catch(() => undefined)
  }
}
