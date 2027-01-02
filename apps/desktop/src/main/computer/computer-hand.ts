import type { Motion } from '../browser/human-motion'
import {
  holdMs,
  settleMs,
  humanPath,
  BRISK_PACE,
  wheelTicks,
  doubleGapMs,
} from '../browser/human-motion'
import { ComputerError, asComputerError } from './computer-error'
import { isApart, brokenAxisOf } from './computer-geometry'
import type { Rect } from './computer-geometry'
import { HandKeys } from './computer-hand-keys'
import { PLATFORM_KEYMAP } from './computer-keys'
import type { KeyChord } from './computer-keys'
import { STILL_MS, STILL_POLL_MS, STILL_WAIT_MAX_MS } from './computer.constants'
import type {
  Point,
  Keymap,
  HandClick,
  InputDriver,
  MouseButton,
  ElementLookup,
} from './computer.types'
import { clickRefusal, elementUnder, pressedSoFar } from './screen-element'
import { refuseSendClick } from './screen-send-guards'
import type { ScreenText } from './screen-text'

const INTERRUPTED =
  'The user moved the mouse or clicked while you were acting, so the action stopped partway. ' +
  'They agreed to this work, so it goes on: take a screenshot, see what changed and do it again.'

const ELEVATED =
  "That window belongs to an app running as administrator: Windows does not let the IDE's " +
  'mouse and keyboard into it. Ask the user to do this step, or to run the app normally.'

/** Человек за мышью дольше потолка ожидания (ADR 0322). */
export const PERSON_BUSY =
  'The user has been using the mouse or keyboard for a long time and has not let go. Nothing was ' +
  'done: say in the chat what is left and ask whether to go on.'

/**
 * Живое время руки: паузы настоящие, обрыв сигнала прерывает их своей причиной. Темп быстрый
 * (ADR 0216): по экрану едет стрелка ИИ, а курсор человека приходит в точку только на нажатие,
 * так что медленная рука лишь заставляла ждать.
 */
export const LIVE_MOTION: Motion = {
  random: Math.random,
  now: () => performance.now(),
  pace: BRISK_PACE,
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(asComputerError(signal))
      if (ms <= 0) return resolve()

      const stop = () => {
        clearTimeout(timer)
        reject(asComputerError(signal as AbortSignal))
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', stop)
        resolve()
      }, ms)

      signal?.addEventListener('abort', stop, { once: true })
    }),
}

const inside = (rect: Rect, point: Point) =>
  point.x >= rect.x &&
  point.y >= rect.y &&
  point.x < rect.x + rect.width &&
  point.y < rect.y + rect.height

const clampInto = (rect: Rect, point: Point): Point => ({
  x: Math.min(Math.max(point.x, rect.x), rect.x + rect.width - 1),
  y: Math.min(Math.max(point.y, rect.y), rect.y + rect.height - 1),
})

/** Сколько держать кнопку, одолжив курсор: приложение видит нажатие, а человек - ничего. */
const BORROWED_HOLD_MS = 25

/**
 * Точка руки - место на экране, а не NaN сбоя пересчёта: иначе отказ пришёл бы от CoreGraphics или
 * Electron без смысла («conversion failure»). Ось - по имени, ничего не нажато.
 */
const assertOnScreen = (at: Point): void => {
  const axis = brokenAxisOf(at)

  if (axis) {
    throw new ComputerError(
      'failed',
      `The point's ${axis} is ${String(at[axis])}, not a place on the screen. Nothing was done: take a screenshot and use its pixels.`,
    )
  }
}

/**
 * Chromium (Chrome, приложения на Electron) будит доступность первым вопросом, а заснувшую после
 * простоя - тоже, и пока дерево не построено, отвечает страницей целиком: под кнопкой «web area».
 * Клик с expect тогда отказывал, и модель тратила ход (живой прогон ADR 0216). Спросить ещё раз:
 * дереву хватает долей секунды.
 */
const UNBUILT_ROLES = new Set(['web area', 'scroll area'])
const WAKE_TRIES = 4
const WAKE_GAP_MS = 150

/**
 * Рука агента на настоящих мыши и клавиатуре (ADR 0057): ведёт курсор путём человека (ADR 0044),
 * держит кнопку, печатает ритмом. Человек главнее: двинул мышь посреди действия - действие
 * обрывается (рука помнит, куда ставила курсор, и видит, что он не там); двигает её или держит
 * клавишу перед действием - рука ждёт тишины.
 *
 * Своя стрелка ИИ (ADR 0139, есть у ввода borrow - мак): путь ведёт только картинка стрелки ИИ, а
 * курсор человека одалживается на миг нажатия, перетаскивания или колеса и возвращается. Его
 * движения тогда рука не ждёт и не считает помехой - ждёт только зажатых кнопки и модификатора.
 */
export class ComputerHand {
  /**
   * Куда рука поставила курсор последним и предпоследним: система догоняет с задержкой. Со своей
   * стрелкой ИИ - где стоит она.
   */
  private placed: Point | null = null
  private previous: Point | null = null
  /** Курсор сейчас одолжен: путь идёт настоящими событиями, а не картинкой. */
  private isBorrowing = false

  /** Клавиатура руки: у системы она одна, и проверки набора - свои (computer-hand-keys). */
  private readonly keyboard: HandKeys

  /**
   * guardsSends - держит ли отправку код у идущего вызова (ADR 0247): у поручения без человека
   * обычные клик по «Send» и Return в поле сообщения отказывают. Без стола (проверки) - держит.
   */
  constructor(
    private readonly input: InputDriver,
    private readonly motion: Motion = LIVE_MOTION,
    keys: Keymap = PLATFORM_KEYMAP,
    private readonly guardsSends: () => boolean = () => true,
  ) {
    this.keyboard = new HandKeys(input, motion, keys, {
      reach: () => this.checkReach(null),
      mark: () => {
        if (!this.input.borrow) this.placed = this.input.cursor()
      },
      guard: () => this.guard(true),
      guardsSends,
    })
  }

  /** Где курсор сейчас - для подписи к снимку; со своей стрелкой ИИ - где она. */
  cursor(): Point {
    return (this.input.borrow && this.placed) || this.input.cursor()
  }

  /**
   * Перед действием: человек не трогает мышь и клавиши. Курсор не там, где его оставила рука,
   * или движется, или зажаты кнопка и модификатор - ждать тишины, но не дольше потолка. Ждать
   * пришлось - onWait: капсула говорит, что мышь у человека (ADR 0322).
   */
  async waitForStill(signal: AbortSignal, onWait?: () => void): Promise<void> {
    const { now, sleep } = this.motion
    const isHolding = () => this.input.isButtonHeld() || this.input.heldFlags() !== 0
    // Своя стрелка ИИ: курсор - человека, двигать его он может сколько угодно.
    const isShared = !this.input.borrow
    let at = this.input.cursor()
    const isMovedByPerson = isShared && this.placed !== null && isApart(at, this.placed)

    if (!isMovedByPerson && !isHolding()) return

    const started = now()
    let quietFrom = now()

    onWait?.()

    while (now() - quietFrom < STILL_MS) {
      if (now() - started > STILL_WAIT_MAX_MS) throw new ComputerError('interrupted', PERSON_BUSY)

      await sleep(STILL_POLL_MS, signal)

      const next = this.input.cursor()

      if ((isShared && isApart(next, at)) || isHolding()) quietFrom = now()

      at = next
    }

    if (isShared) this.placed = null
  }

  /**
   * Довести курсор до точки путём руки; с кнопкой - это перетаскивание. Со своей стрелкой ИИ (и не
   * посреди одолженного курсора) путём идёт только она.
   */
  async moveTo(to: Point, area: Rect, signal: AbortSignal, held?: MouseButton): Promise<void> {
    assertOnScreen(to)

    if (this.input.borrow && !this.isBorrowing) return this.glide(to, signal)

    const { now, sleep, random, pace } = this.motion
    const from = this.input.cursor()
    // Путь дуги и проскок у края дисплея не уходят за него: система прижала бы курсор к краю, и
    // рука приняла бы это за руку человека. Переезд на другой дисплей идёт без прижима.
    const isSameDisplay = inside(area, from)
    const steps = humanPath(from, to, random, pace).map((step) =>
      isSameDisplay ? { ...clampInto(area, step), at: step.at } : step,
    )
    const started = now()

    this.placed = from
    this.previous = null

    for (const [index, step] of steps.entries()) {
      const next = steps[index + 1]

      // Опоздавшие шаги пропускаются - путь тот же, рука не замедляется. Последний - всегда.
      if (next && next.at <= now() - started) continue

      await sleep(step.at - (now() - started), signal)
      this.guard(isSameDisplay)
      this.input.mouse(held ? 'drag' : 'move', { x: step.x, y: step.y }, held ?? 'left', 1, 0)
      this.previous = this.placed
      this.placed = { x: step.x, y: step.y }
    }
  }

  /**
   * Клик с модификаторами (⌘-клик): они нажимаются своими клавишами вокруг клика. Прямо перед
   * каждым нажатием - что под точкой (ADR 0119): пока рука шла, окно могло перерисоваться. Не то,
   * что задумано (expect), или действующий элемент без expect - нажатие не уходит. Ответ - что
   * было под первым нажатием.
   */
  async click(
    at: Point,
    area: Rect,
    options: HandClick,
    signal: AbortSignal,
  ): Promise<ElementLookup> {
    const { sleep, random, pace } = this.motion
    let first: ElementLookup | null = null

    this.checkReach(at)
    await this.moveTo(at, area, signal)
    await sleep(settleMs(random, pace), signal)
    await this.wake(at, options.expect, signal)
    await this.deliver(at, () =>
      this.keyboard.holding(options.modifiers, signal, async (flags) => {
        for (let click = 1; click <= options.count; click += 1) {
          if (click > 1) await sleep(doubleGapMs(random, pace), signal)

          this.guard(true)

          const seen = elementUnder(this.input, at)
          const refusal = clickRefusal(seen, options.expect)

          if (refusal) {
            throw new ComputerError('mismatch', `${refusal} ${pressedSoFar(first, click - 1)}`)
          }

          // Кнопку отправки у набранного обычный клик не жмёт там, где отправку держит код; send
          // сверяет здесь же (ADR 0240, 0247).
          if (click === 1) {
            if (options.beforePress) options.beforePress(seen)
            else if (this.guardsSends()) refuseSendClick(seen, this.input)
          }

          first ??= seen
          this.input.mouse('down', at, options.button, click, flags)
          // Кнопку отпускают всегда: обрыв посреди нажатия не должен оставить её зажатой.
          await sleep(this.input.borrow ? BORROWED_HOLD_MS : holdMs(random, pace)).finally(() =>
            this.input.mouse('up', at, options.button, click, flags),
          )
        }
      }),
    )

    return first ?? elementUnder(this.input, at)
  }

  async drag(from: Point, to: Point, area: Rect, signal: AbortSignal): Promise<void> {
    const { sleep, random, pace } = this.motion

    this.checkReach(from)
    await this.moveTo(from, area, signal)
    await sleep(settleMs(random, pace), signal)
    // Со своей стрелкой ИИ курсор одолжен на всё перетаскивание: путь с кнопкой - настоящий.
    await this.deliver(from, async () => {
      this.guard(true)
      this.input.mouse('down', from, 'left', 1, 0)

      try {
        await sleep(holdMs(random, pace), signal)
        await this.moveTo(to, area, signal, 'left')
        await sleep(settleMs(random, pace), signal)
      } finally {
        // Отпустить там, где курсор сейчас: если мышь перехватил человек, событие с точкой
        // назначения дёрнуло бы курсор у него из-под руки. Одолженный курсор - у руки.
        this.input.mouse('up', this.input.borrow ? to : this.input.cursor(), 'left', 1, 0)
      }
    })
  }

  /** Колесо в точке: серия убывающих толчков, как трекпад (ADR 0044). */
  async scroll(at: Point, area: Rect, down: number, right: number, signal: AbortSignal) {
    const { now, sleep, random, pace } = this.motion

    this.checkReach(at)
    await this.moveTo(at, area, signal)
    await sleep(settleMs(random, pace), signal)
    // Колесо крутит окно под курсором: со своей стрелкой ИИ курсор одолжен на все толчки.
    await this.deliver(at, async () => {
      const started = now()

      for (const tick of wheelTicks(right, down)) {
        await sleep(tick.at - (now() - started), signal)
        this.guard(true)
        this.input.scroll(tick.dy, tick.dx)
      }
    })
  }

  /**
   * Навести мышь (подсказка, меню по наведению). Со своей стрелкой ИИ курсор приходит в точку на
   * миг: перенос назад событий не шлёт, и приложение помнит мышь в точке, пока человек не двинет свою.
   */
  async hover(to: Point, area: Rect, signal: AbortSignal): Promise<void> {
    await this.moveTo(to, area, signal)
    await this.deliver(to, () => Promise.resolve())
  }

  /**
   * Текст в то, что сейчас в фокусе (computer-hand-keys): вставкой или знаками, переводы строки -
   * Shift+Return, submit - Return после однострочного.
   */
  type(text: string, signal: AbortSignal, submit = false): Promise<void> {
    return this.keyboard.type(text, signal, submit)
  }

  /** Сочетание клавиш repeat раз, как его жмёт человек. */
  press(chord: KeyChord, repeat: number, signal: AbortSignal): Promise<void> {
    return this.keyboard.press(chord, repeat, signal)
  }

  /** Клавиша отправки сообщения - только из send, после его сверки (ADR 0240). */
  pressToSend(chord: KeyChord, signal: AbortSignal): Promise<void> {
    return this.keyboard.press(chord, 1, signal, true)
  }

  /** Подождать в темпе руки: стоп человека обрывает и это. */
  pause(ms: number, signal: AbortSignal): Promise<void> {
    return this.motion.sleep(ms, signal)
  }

  /** Поле с фокусом и переписка текстом; система не умеет - null. */
  screenText(): ScreenText | null {
    return this.input.screenText ?? null
  }

  /**
   * Клик с expect по странице Chromium, чьё дерево доступности ещё не построено (UNBUILT_ROLES):
   * подождать, пока под точкой появится настоящий элемент, но не дольше WAKE_TRIES вопросов.
   * Курсор человека не трогается - вопрос по точке, без нажатия.
   */
  private async wake(at: Point, expect: string | undefined, signal: AbortSignal): Promise<void> {
    if (expect === undefined) return

    for (let tries = 0; tries < WAKE_TRIES; tries += 1) {
      const { element } = elementUnder(this.input, at)

      if (!element || element.isActionable || !UNBUILT_ROLES.has(element.role)) return

      await this.motion.sleep(WAKE_GAP_MS, signal)
    }
  }

  /**
   * Достанет ли рука до окна в точке (null - до окна в фокусе). Windows не пускает ввод обычной
   * программы в приложение, запущенное от администратора, и не говорит об этом: клик просто
   * пропал бы. На маке такого запрета нет.
   */
  private checkReach(at: Point | null): void {
    if (at) assertOnScreen(at)

    if (this.input.canReach && !this.input.canReach(at)) {
      throw new ComputerError('blocked', ELEVATED)
    }
  }

  /**
   * Путь руки картинкой стрелки ИИ (ADR 0139): курсор человека не трогается, стрелка ИИ едет из
   * своего места (в первый раз - оттуда, где курсор человека).
   */
  private async glide(to: Point, signal: AbortSignal): Promise<void> {
    const { now, sleep, random, pace } = this.motion
    const steps = humanPath(this.placed ?? this.input.cursor(), to, random, pace)
    const started = now()

    for (const [index, step] of steps.entries()) {
      const next = steps[index + 1]

      // Опоздавшие шаги пропускаются, как у настоящего пути. Последний - всегда.
      if (next && next.at <= now() - started) continue

      await sleep(step.at - (now() - started), signal)
      this.placed = { x: step.x, y: step.y }
      this.input.aim?.(this.placed)
    }
  }

  /**
   * Нажать в точке (ADR 0139): со своей стрелкой ИИ - одолжив курсор: он встаёт в точку событием
   * движения, работа жмёт, курсор возвращается к человеку. Иначе курсор уже в точке.
   */
  private async deliver(at: Point, work: () => Promise<void>): Promise<void> {
    const { borrow } = this.input

    if (!borrow || this.isBorrowing) return work()

    this.isBorrowing = true

    try {
      await borrow(async () => {
        this.input.mouse('move', at, 'left', 1, 0)
        await work()
      })
    } finally {
      this.isBorrowing = false
    }
  }

  /**
   * Курсор там, куда его поставила рука; нет - мышь взял человек, действие обрывается. Со своей
   * стрелкой ИИ курсор - человека, и это не помеха.
   */
  private guard(isChecked: boolean): void {
    if (!isChecked || !this.placed || this.input.borrow) return

    const at = this.input.cursor()

    if (isApart(at, this.placed) && (!this.previous || isApart(at, this.previous))) {
      this.placed = null
      throw new ComputerError('interrupted', INTERRUPTED)
    }
  }
}
