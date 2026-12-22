import type { DebugBarState, DebugBarFailure, DebugBarRestart } from '@shared/connectors'

import { isQuiet, browserKey } from './debug-bar'
import type { BrowserProcess } from './debug-bar'
import type { QuitAsk, QuitAsks } from './debug-bar-asks'

/** Что перезапуску нужно от системы: в тестах - подделки. */
export type DebugBarPorts = {
  /** Браузеры, в которых работает расширение этой IDE; не прочлись - null. */
  list: () => Promise<BrowserProcess[] | null>
  /** Попросить браузер выйти, как из меню; false - так нельзя (Windows), выходит человек. */
  askToQuit: (pid: number) => boolean
  isAlive: (pid: number) => boolean
  /** Запустить браузер снова без плашки; false - не запустился. */
  launch: (browser: BrowserProcess) => Promise<boolean>
  /** Общая на все IDE память перезапусков: кому уже послан сигнал и кто ждёт выхода. */
  asks: QuitAsks
  /** Номер своего процесса: им IDE помечает перезапуск, который ждёт сама. */
  self: number
  /** IDE выходит посреди ожидания: ждать дальше отдельному процессу; его номер или null. */
  handOff: (browser: BrowserProcess, untilMs: number) => Promise<number | null>
  changed: () => void
}

export type DebugBarTiming = {
  /** Как часто проверять, вышел ли браузер. */
  pollMs: number
  /**
   * Сколько ждать обычного выхода, прежде чем сказать «браузер ещё открыт»: Chrome выходит за
   * доли секунды - замер ADR 0180, - если страница не спрашивает «Покинуть сайт?».
   */
  askMs: number
  /** Сколько вообще ждать выхода: дальше человек, видимо, остался на странице. */
  deadlineMs: number
  /** Пауза перед чтением процессов: профили подключаются пачкой. */
  refreshMs: number
  /**
   * Сколько ждать, пока запущенный браузер снова подключит расширение: до тех пор окно говорит
   * «открываем», а не показывает ушедший браузер или пустоту. Замер ADR 0180 - около секунды.
   */
  openMs: number
}

export const DEBUG_BAR_TIMING: DebugBarTiming = {
  pollMs: 400,
  askMs: 4000,
  deadlineMs: 5 * 60_000,
  refreshMs: 500,
  openMs: 30_000,
}

/**
 * Перезапуск в пути: что видит окно, кого запускать после выхода, когда начали, послан ли
 * процессу сигнал выхода (этой IDE или раньше другой), запущен ли уже браузер и какие ещё
 * браузеры были на связи в момент выхода - новый процесс среди них не ищут.
 */
type Restarting = DebugBarRestart & {
  browser: BrowserProcess
  since: number
  signaled: boolean
  launched: boolean
  others: number[]
}

const sameList = (a: readonly BrowserProcess[], b: readonly BrowserProcess[]): boolean =>
  JSON.stringify(a) === JSON.stringify(b)

/** Запас к сроку ожидания, после которого чужая отметка «жду выхода» считается брошенной. */
const OWNER_SLACK_MS = 60_000

/**
 * Плашка «started debugging this browser» и её перезапуск без неё (ADR 0180). Знает браузеры,
 * в которых работает расширение этой IDE, и запущены ли они с ключом без плашки; по кнопке
 * человека просит браузер выйти (на Windows выходит человек), ждёт его выхода и запускает
 * снова - с ключом и восстановлением окон. Сам по себе ничего не перезапускает.
 */
export class DebugBarControl {
  private browsers: BrowserProcess[] = []
  private restarting: Restarting | null = null
  private failure: DebugBarFailure | null = null
  private poll: ReturnType<typeof setInterval> | null = null
  private soon: ReturnType<typeof setTimeout> | null = null
  private openWait: ReturnType<typeof setTimeout> | null = null
  private reading: Promise<void> | null = null
  private readAgain = false
  /** Нажатие уже разбирается (чтение общего файла): второе нажатие не начинает второй перезапуск. */
  private starting = false
  private disposed = false

  constructor(
    private readonly ports: DebugBarPorts,
    private readonly timing: DebugBarTiming = DEBUG_BAR_TIMING,
    private readonly now: () => number = Date.now,
  ) {}

  state(): DebugBarState {
    const restart = this.restarting

    return {
      browsers: this.browsers.map(({ pid, name, args }) => ({ pid, name, quiet: isQuiet(args) })),
      restart: restart
        ? { pid: restart.pid, name: restart.name, step: restart.step, manual: restart.manual }
        : null,
      failure: this.failure,
    }
  }

  /** Перечитать браузеры чуть позже: профиль подключился или ушёл. */
  refreshSoon(): void {
    if (this.disposed) return

    if (this.soon) clearTimeout(this.soon)

    this.soon = setTimeout(() => {
      this.soon = null
      void this.refresh()
    }, this.timing.refreshMs)
    this.soon.unref()
  }

  /**
   * Перечитать браузеры. Чтение в пути - ещё одно после него, а не второе параллельно. Появился
   * новый процесс браузера (его открыли заново, хоть сам человек) - прежний сбой уже не про
   * него; ушедший браузер сбой не снимает: он и ушёл из-за перезапуска.
   */
  refresh(): Promise<void> {
    if (this.reading) {
      this.readAgain = true

      return this.reading
    }

    this.reading = (async () => {
      do {
        this.readAgain = false

        const found = await this.ports.list()

        if (this.disposed || !found || sameList(found, this.browsers)) continue

        if (found.some(({ pid }) => !this.browsers.some((known) => known.pid === pid)))
          this.failure = null

        this.browsers = found
        this.ports.changed()
        this.settleIfBack()
      } while (this.readAgain && !this.disposed)
    })().finally(() => {
      this.reading = null
    })

    return this.reading
  }

  /**
   * Перезапустить браузер без плашки: попросить выйти и ждать выхода. Сигнал выхода - только
   * если его этому процессу ещё не слали (ни эта IDE, ни другая): иначе выходит человек, как на
   * Windows. Браузер уже закрыт - сбой gone; его перезапускает другая IDE - elsewhere; перезапуск
   * уже идёт или браузера нет в списке (окно устарело) - ничего.
   */
  async restart(pid: number): Promise<void> {
    const browser = this.browsers.find((item) => item.pid === pid)

    if (this.disposed || this.restarting || this.starting || !browser) return

    this.starting = true
    this.failure = null

    try {
      await this.begin(browser)
    } finally {
      this.starting = false
    }
  }

  private async begin(browser: BrowserProcess): Promise<void> {
    const { pid, name } = browser

    if (!this.ports.isAlive(pid)) {
      this.failure = { name, reason: 'gone' }
      this.ports.changed()
      this.refreshSoon()

      return
    }

    const key = browserKey(browser)
    const known = await this.ports.asks.get(key)

    if (this.disposed) return

    if (known && this.isOwnedElsewhere(known)) {
      this.failure = { name, reason: 'elsewhere' }
      this.ports.changed()

      return
    }

    const asked = !known?.asked && this.ports.askToQuit(pid)
    const restart: Restarting = {
      pid,
      name,
      step: asked ? 'closing' : 'waiting',
      manual: !asked,
      browser,
      since: this.now(),
      signaled: asked || Boolean(known?.asked),
      launched: false,
      others: [],
    }

    this.restarting = restart
    this.ports.changed()
    this.poll = setInterval(() => void this.tick(), this.timing.pollMs)
    this.poll.unref()
    // Отметка - после сигнала, но до любого ожидания: выход IDE во время записи её не потеряет.
    await this.ports.asks
      .put(key, { asked: restart.signaled, owner: this.ports.self, at: restart.since })
      .catch((error: unknown) => console.warn('[browser] перезапуск не записался', error))
  }

  /** Человек передумал: IDE больше не ждёт выхода и не запускает браузер. Запуск уже идёт - поздно. */
  cancel(): void {
    const restart = this.restarting

    if (!restart || restart.step === 'opening') return

    this.stopPolling()
    this.restarting = null
    void this.letGo(restart, null)
    this.ports.changed()
  }

  /**
   * IDE выходит. Браузер, которого ждали, ещё открыт - ждать дальше и запустить его остаётся
   * отдельному процессу: иначе человек ответил бы «Покинуть», а браузер так и не открылся бы.
   */
  async dispose(): Promise<void> {
    const restart = this.restarting

    this.disposed = true
    this.stopPolling()

    if (this.soon) clearTimeout(this.soon)

    if (this.openWait) clearTimeout(this.openWait)

    this.soon = null
    this.openWait = null

    if (!restart || restart.step === 'opening') return

    const left = this.timing.deadlineMs - (this.now() - restart.since)
    const waiter = left > 0 ? await this.ports.handOff(restart.browser, left) : null

    await this.letGo(restart, waiter)
  }

  /** Чужая отметка «жду выхода» жива: её процесс есть и срок ожидания не вышел. */
  private isOwnedElsewhere({ owner, at }: QuitAsk): boolean {
    return (
      owner !== null &&
      owner !== this.ports.self &&
      this.ports.isAlive(owner) &&
      this.now() - at < this.timing.deadlineMs + OWNER_SLACK_MS
    )
  }

  /** Эта IDE больше не ждёт выхода: ждёт другой процесс (owner) или никто (null). */
  private letGo(restart: Restarting, owner: number | null): Promise<void> {
    return this.ports.asks
      .put(browserKey(restart.browser), { asked: restart.signaled, owner, at: this.now() })
      .catch((error: unknown) => console.warn('[browser] перезапуск не записался', error))
  }

  private async tick(): Promise<void> {
    const restart = this.restarting

    if (!restart || restart.step === 'opening') return

    if (this.ports.isAlive(restart.pid)) {
      const waited = this.now() - restart.since

      if (waited > this.timing.deadlineMs) {
        this.stopPolling()
        this.restarting = null
        this.failure = { name: restart.name, reason: 'not-closed' }
        void this.letGo(restart, null)
        this.ports.changed()
      } else if (restart.step === 'closing' && waited > this.timing.askMs) {
        restart.step = 'waiting'
        this.ports.changed()
      }

      return
    }

    // Браузер вышел: его строки больше нет, пока не подключится новый процесс; его процесса нет -
    // и отметка о нём в общем файле не нужна.
    this.stopPolling()
    void this.ports.asks
      .remove(browserKey(restart.browser))
      .catch((error: unknown) => console.warn('[browser] перезапуск не стёрся', error))
    this.browsers = this.browsers.filter(({ pid }) => pid !== restart.pid)
    restart.others = this.browsers.map(({ pid }) => pid)
    restart.step = 'opening'
    this.ports.changed()

    const opened = await this.ports.launch(restart.browser)

    if (this.disposed) return

    if (!opened) {
      this.restarting = null
      this.failure = { name: restart.name, reason: 'not-opened' }
      this.ports.changed()

      return
    }

    restart.launched = true
    // Расширение может не подключиться (выключено в новом запуске) - «открываем» не висит вечно.
    this.openWait = setTimeout(() => this.finishOpening(), this.timing.openMs)
    this.openWait.unref()
    this.settleIfBack()
    this.refreshSoon()
  }

  /** Новый процесс браузера подключил расширение - перезапуск окончен. */
  private settleIfBack(): void {
    const restart = this.restarting

    if (restart?.step !== 'opening' || !restart.launched) return

    const isNew = ({ pid }: BrowserProcess) => pid !== restart.pid && !restart.others.includes(pid)

    if (this.browsers.some(isNew)) this.finishOpening()
  }

  private finishOpening(): void {
    if (this.openWait) clearTimeout(this.openWait)

    this.openWait = null

    if (!this.restarting) return

    this.restarting = null
    this.ports.changed()
  }

  private stopPolling(): void {
    if (this.poll) clearInterval(this.poll)

    this.poll = null
  }
}
