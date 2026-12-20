import type { ComputerPermission } from '@shared/computer'

import { isMultiline } from '../browser/typed-lines'
import { assertComputerAccess } from './computer-access'
import type { Aim, ComputerPort, ComputerAnswer } from './computer-agent.types'
import { openApp } from './computer-apps'
import {
  pausedNote,
  scrollNote,
  waitedNote,
  shotCaption,
  SCROLL_STILL,
  ComputerCamera,
} from './computer-camera'
import type { Look } from './computer-camera'
import type { DeskCall } from './computer-desk.types'
import { ComputerError } from './computer-error'
import { toShot, regionOf, toScreen, displayToShoot } from './computer-geometry'
import type { Display, ShotFrame } from './computer-geometry'
import { LIVE_MOTION } from './computer-hand'
import type { KeyChord } from './computer-keys'
import { shootRegion, listDisplays, orderedDisplays } from './computer-screen'
import type { Picture } from './computer-screen'
import {
  glance,
  outdated,
  LOOK_AGAIN,
  SHOOT_AGAIN,
  changedSince,
  isTouchedSince,
  windowsChangedAt,
} from './computer-seen'
import type { Seen, Glance } from './computer-seen'
import type { Point, MouseButton } from './computer.types'
import { clickedText } from './screen-element'
import { sendTargets, ScreenSender } from './screen-send'
import type { ScreenSendRequest } from './screen-send'
import { waitPlan, AFTER_OPEN, AFTER_ACTION } from './screen-settle'
import { secretHands, typeSecretAt } from './secret-typing'
import type { SecretDecide } from './secret-typing'
import { ShotMemory } from './shot-memory'

const MISMATCH_NEXT = 'Look at this screenshot before you click again.'

/** Клавиатуре точка не нужна: под капсулой она не бьёт никогда, а сверяются окна перед ней. */
const NOWHERE = (): Point[] => []

/**
 * Computer Use (ADR 0057): снимки экрана и действия настоящими мышью и клавиатурой от имени
 * разговора. Координаты модели - пиксели её последнего снимка; после каждого действия она
 * получает новый снимок того же дисплея, а снимок, который уже не правда об экране, действие не
 * пускает (ADR 0129). Всё идёт через стол: один разговор за раз, пауза и остановка человеком.
 */
export class ComputerAgent {
  /** Что видел каждый разговор: снимок, его пиксели, брал ли он компьютер. */
  private readonly memory = new ShotMemory()
  /** Снимки: сразу и когда экран успокоился (ADR 0216). */
  private readonly camera: ComputerCamera
  /** Сообщения людям: черновики разговоров и сверка перед нажатием (ADR 0240). */
  private readonly sender: ScreenSender

  constructor(private readonly port: ComputerPort) {
    this.camera = new ComputerCamera({
      hiddenFromShot: (shoot) => port.hiddenFromShot(shoot),
      mark: () => ({ ...this.glance(), pauses: port.desk.pauses, letGos: port.desk.letGos }),
    })
    this.sender = new ScreenSender(port.hand)
  }

  screenshot(
    call: DeskCall,
    displayNumber: number | null,
    waitMs: number,
  ): Promise<ComputerAnswer> {
    return this.port.desk.run({ ...call, looks: true }, async (signal, pausedMs) => {
      this.need(['screen'])

      const display = this.pick(call, displayNumber)

      if (waitMs <= 0) return this.shoot(call, display, pausedNote(pausedMs))

      // Ждать по экрану, а не по часам (ADR 0216): что-то случилось и успокоилось - снимок сразу.
      // Отсчёт - от того, что модель видела последним: перемена, пока она думала, - тоже перемена.
      const before = this.memory.pixelsOf(call.key)
      const look = await this.camera.settled(display, { plan: waitPlan(waitMs), signal, before })

      return this.answer(call, look, [pausedNote(pausedMs), waitedNote(look, waitMs)].join(' '))
    })
  }

  /** Область последнего снимка в полной плотности экрана: мелкий текст, значки. */
  zoom(call: DeskCall, corners: [number, number, number, number]): Promise<Picture> {
    return this.port.desk.run({ ...call, looks: true }, async () => {
      this.need(['screen'])

      const frame = this.frameOf(call)

      return this.port.hiddenFromShot(() => shootRegion(frame.display, regionOf(frame, corners)))
    })
  }

  /** Клик; ответ - что нажато (ADR 0119), а не голые координаты: модель сверяет с намерением. */
  click(
    call: DeskCall,
    at: { x: number; y: number },
    options: { button: MouseButton; count: number; chord: KeyChord | null; expect?: string },
  ): Promise<ComputerAnswer> {
    const target = (frame: ShotFrame) => [toScreen(frame, at.x, at.y)]

    return this.act(call, target, async (frame, signal) => {
      const point = toScreen(frame, at.x, at.y)
      const modifiers = options.chord?.modifiers ?? []
      const seen = await this.port.hand.click(
        point,
        frame.display.bounds,
        { ...options, modifiers },
        signal,
      )

      return clickedText(seen, at)
    })
  }

  move(call: DeskCall, at: { x: number; y: number }): Promise<ComputerAnswer> {
    const target = (frame: ShotFrame) => [toScreen(frame, at.x, at.y)]

    return this.act(call, target, async (frame, signal) => {
      await this.port.hand.hover(toScreen(frame, at.x, at.y), frame.display.bounds, signal)

      return `The pointer is at (${at.x}, ${at.y}).`
    })
  }

  drag(
    call: DeskCall,
    from: { x: number; y: number },
    to: { x: number; y: number },
  ): Promise<ComputerAnswer> {
    const ends = (frame: ShotFrame) => [
      toScreen(frame, from.x, from.y),
      toScreen(frame, to.x, to.y),
    ]

    return this.act(call, ends, async (frame, signal) => {
      const [start, end] = ends(frame) as [Point, Point]

      await this.port.hand.drag(start, end, frame.display.bounds, signal)

      return `Dragged from (${from.x}, ${from.y}) to (${to.x}, ${to.y}).`
    })
  }

  scroll(
    call: DeskCall,
    at: { x: number; y: number },
    by: { down: number; right: number },
  ): Promise<ComputerAnswer> {
    const target = (frame: ShotFrame) => [toScreen(frame, at.x, at.y)]

    return this.act(
      call,
      target,
      async (frame, signal) => {
        const [point] = target(frame) as [Point]

        await this.port.hand.scroll(point, frame.display.bounds, by.down, by.right, signal)

        return `Scrolled at (${at.x}, ${at.y}).`
      },
      { stillNote: SCROLL_STILL },
    )
  }

  /**
   * Набор текста; submit - Return после него. Без submit модель сверяет набранное по снимку до
   * Return: сообщение людям не уходит вслепую, строки легли Shift+Return (ADR 0095).
   */
  type(call: DeskCall, text: string, submit: boolean): Promise<ComputerAnswer> {
    return this.act(call, NOWHERE, async (_frame, signal) => {
      this.sender.beforeTyping(call.key, text)
      await this.port.hand.type(text, signal, submit)

      if (submit) return `Typed ${text.length} characters and pressed Return.`

      const lines = isMultiline(text) ? '; line breaks went in as Shift+Return' : ''

      return `Typed ${text.length} characters${lines}. Check the field in this screenshot: the text, the lines, the right chat. A message to people goes only with send, after the user approves this text.`
    })
  }

  /**
   * Секрет хранилища (ADR 0168, 0173): та же сверка экрана, что у набора, потом поле с фокусом и
   * решение хранилища (decide может спросить человека) внутри того же хода - его нажатия на вопрос
   * не считаются работой на экране, а фокус возвращается туда, где был на снимке.
   */
  typeSecret(call: DeskCall, decide: SecretDecide, submit: boolean): Promise<ComputerAnswer> {
    return this.act(call, NOWHERE, async (_frame, signal, seen) => {
      const hands = secretHands(this.port.keys, this.port.hand, () => this.glance(), submit)
      const what = await typeSecretAt(seen, hands, decide, signal)

      return submit ? `Typed the ${what} and pressed Return.` : `Typed the ${what}.`
    })
  }

  /**
   * Отправка сообщения людям (ADR 0240): прямо перед нажатием кнопки или клавиши - сверка поля с
   * одобренным текстом, вложений и переписки с той, что была в начале набора.
   */
  send(call: DeskCall, request: ScreenSendRequest): Promise<ComputerAnswer> {
    return this.act(call, sendTargets(request), (frame, signal) =>
      this.sender.send(call.key, frame, request, signal),
    )
  }

  key(call: DeskCall, chord: KeyChord, label: string, repeat: number): Promise<ComputerAnswer> {
    return this.act(call, NOWHERE, async (_frame, signal) => {
      await this.port.hand.press(chord, repeat, signal)

      return repeat > 1 ? `Pressed ${label} ${repeat} times.` : `Pressed ${label}.`
    })
  }

  /** Запустить приложение или вывести его вперёд: open -a на маке, меню «Пуск» на Windows. */
  openApp(call: DeskCall, name: string): Promise<ComputerAnswer> {
    return this.port.desk.run(call, async (signal) => {
      this.need(['screen'])
      await this.port.beforeAct?.(call.key, signal)

      const opened = await openApp(name, signal)
      const look = await this.camera.settled(this.pick(call, null), { plan: AFTER_OPEN, signal })

      return this.answer(call, look, `Opened ${opened}.`)
    })
  }

  /**
   * Точки метки показа Walkthrough (ADR 0134) по последнему снимку разговора (key) - в точках
   * экрана. Снимок не годится для действия (нет его, пауза, перерыв, другой дисплей) или окна в
   * точках метки поменялись - отказ словами: метка поверх другого окна обманула бы человека. Ввод
   * человека не помеха: слушая показ, он двигает мышь.
   */
  aim(key: string, pixels: readonly Point[]): Aim {
    const seen = this.memory.seenBy(key)
    const reason = this.outdatedOf(seen)

    if (reason || !seen) return { refusal: reason ?? SHOOT_AGAIN }

    const { frame } = seen
    const onScreen = (pixel: Point) => toScreen(frame, pixel.x, pixel.y)
    const changed = windowsChangedAt(seen, this.glance(), pixels.map(onScreen))

    return changed ? { refusal: changed } : { display: frame.display, toScreen: onScreen }
  }

  /** Что сейчас на экране помимо картинки: окна и время ввода - сверять метки с ним потом. */
  glance(): Glance {
    return glance(this.port.witness, LIVE_MOTION.now())
  }

  /**
   * Человек трогал мышь или клавиатуру после последнего снимка разговора (ADR 0135): свои события
   * рука шлёт до снимка после действия, так что ввод после него - чужой. Снимка нет - нет.
   */
  touched(key: string): boolean {
    const seen = this.memory.seenBy(key)

    return seen !== undefined && isTouchedSince(seen, this.glance())
  }

  /**
   * Точки экрана - в пиксели последнего снимка разговора (ADR 0135): пометки человека модель
   * получает в координатах своего снимка. Снимка нет или точка на другом дисплее - null.
   */
  pixelsOf(key: string, points: readonly Point[]): Point[] | null {
    const frame = this.memory.seenBy(key)?.frame

    if (!frame) return null

    const pixels = points.map((point) => toShot(frame, point))

    return pixels.every((pixel) => pixel !== null) ? pixels : null
  }

  /** Сколько мс назад был последний ввод мыши и клавиатуры (и руки ИИ); не знаем - null. */
  quietMs(): number | null {
    const { inputAt } = this.glance()

    return inputAt === null ? null : LIVE_MOTION.now() - inputAt
  }

  /**
   * Отдать компьютер человеку (ADR 0134): показ просит его сделать шаг самому. Капсула и стрелка ИИ
   * уходят сразу; следующее действие ИИ - только по свежему снимку (стол считает перерыв).
   */
  handOver(key: string): void {
    this.port.desk.idle(key)
  }

  /**
   * Модель сказала, что её шаг - последний (ADR 0253): экран человека свободен сразу, не дожидаясь,
   * пока она допишет ответ. Снимок остаётся: передумала - следующее действие идёт по нему.
   */
  done(key: string): void {
    this.port.desk.done(key)
  }

  /** Разговор закрыт: его снимок больше не нужен, компьютер - свободен. */
  endConversation(key: string): void {
    this.memory.forget(key)
    this.sender.forget(key)
    this.port.desk.endConversation(key)
  }

  /** Процесс разговора кончился: возвращать к чату, которого нет, нечего. */
  release(key: string): void {
    this.memory.release(key)
    this.port.desk.release(key)
  }

  /**
   * Работа разговора встала: капсула уходит сразу (ComputerDesk.idle). Брал он в этой работе
   * компьютер - человека возвращают к его чату (ADR 0130), но только если тот после последнего
   * снимка ИИ не трогал мышь и клавиатуру: иначе он уже работает сам (нажал Stop, пишет в другом
   * окне), и фокус, вырванный из-под рук, унёс бы его набор в поле чата.
   */
  idle(key: string): void {
    this.port.desk.idle(key)

    if (!this.memory.takeUsed(key)) return

    const seen = this.memory.seenBy(key)

    if (seen && isTouchedSince(seen, this.glance())) return

    this.port.finished(key)
  }

  private need(permissions: ComputerPermission[]): void {
    assertComputerAccess(this.port.access(), permissions)
  }

  /**
   * Почему последний снимок разговора уже не правда об экране, не глядя на экран: его нет, после
   * него была пауза или перерыв, дисплей не тот (ADR 0129). Правда - null.
   */
  private outdatedOf(seen: Seen | undefined): string | null {
    const display = seen && listDisplays().find((one) => one.id === seen.frame.display.id)

    return outdated(seen, this.port.desk, display, Date.now())
  }

  /** Снимок для zoom: его область - пиксели последнего снимка, и он должен быть ещё правдой. */
  private frameOf(call: DeskCall): ShotFrame {
    const seen = this.memory.seenBy(call.key)
    const reason = this.outdatedOf(seen)

    if (reason || !seen) throw new ComputerError('no-shot', `${reason ?? ''} ${SHOOT_AGAIN}`.trim())

    return seen.frame
  }

  /**
   * Сначала экран, потом действие (ADR 0129): снимок, по которому модель называет точки, должен
   * быть правдой. Его нет, после него была пауза или перерыв, человек трогал мышь или клавиатуру,
   * окна в точках действия (у клавиатуры - перед ней) открылись, закрылись или сдвинулись -
   * действие не идёт, модель получает свежий снимок и решает заново. Иначе рука действует,
   * приложение перерисовывается - и модель получает новый снимок того же дисплея. Капсула
   * пропускает клики сквозь себя, только если рука бьёт в точку под ней (targets): иначе нажатие
   * человека на Stop посреди действия проваливалось бы в приложение под капсулой.
   */
  private act(
    call: DeskCall,
    targets: (frame: ShotFrame) => Point[],
    work: (frame: ShotFrame, signal: AbortSignal, seen: Seen) => Promise<string>,
    options: { stillNote?: string } = {},
  ): Promise<ComputerAnswer> {
    return this.port.desk.run(call, async (signal) => {
      this.need(['accessibility', 'screen'])
      // Показ: сначала договорить то, что модель сказала перед действием, - потом сверка экрана.
      await this.port.beforeAct?.(call.key, signal)

      const seen = this.memory.seenBy(call.key)
      const reason = this.outdatedOf(seen)

      if (reason || !seen) return this.refuse(call, reason ?? '')

      const { frame } = seen

      // Человек двигает мышь - дождаться, пока отпустит, и уже тогда сверять экран.
      await this.port.hand.waitForStill(signal)

      const points = targets(frame)
      const changed = changedSince(seen, this.glance(), points)

      if (changed) return this.refuse(call, changed)

      const isUnder = points.some((point) => this.port.covers(point))
      // Кадр до действия (ADR 0216): перемена, которую действие сделало мгновенно, видна сразу.
      const before = await this.camera.before(frame.display)

      if (isUnder) this.port.passThrough(true)

      let said: string
      let isRefusal = false

      try {
        said = await work(frame, signal, seen)
      } catch (error) {
        // Проверка не пустила нажатие или набор: модель видит, что там на самом деле, - свежим
        // снимком.
        if (!(error instanceof ComputerError)) throw error
        if (error.code !== 'mismatch' && error.code !== 'moved') throw error

        said = `${error.message} ${error.code === 'mismatch' ? MISMATCH_NEXT : LOOK_AGAIN}`
        isRefusal = true
      } finally {
        if (isUnder) this.port.passThrough(false)
      }

      const look = await this.camera.settled(frame.display, { plan: AFTER_ACTION, signal, before })
      const still = look.hasChanged ? '' : (options.stillNote ?? '')
      const answer = this.answer(call, look, [said, still].filter(Boolean).join(' '), points[0])

      return isRefusal ? { ...answer, isRefusal } : answer
    })
  }

  /**
   * Действие не сделано: экран уже не тот, что на снимке модели. Ответ - свежий снимок дисплея
   * прошлого снимка (нет его - где мышь) и причина: модель смотрит заново, а не жмёт вслепую.
   */
  private async refuse(call: DeskCall, reason: string): Promise<ComputerAnswer> {
    const answer = await this.shoot(call, this.pick(call, null), `${reason} ${LOOK_AGAIN}`)

    return { ...answer, isRefusal: true }
  }

  /** Какой дисплей снимать: названный, иначе прошлый, иначе тот, где сейчас мышь. */
  private pick(call: DeskCall, number: number | null): Display {
    const last = this.memory.seenBy(call.key)?.frame.display.id

    return displayToShoot(orderedDisplays(), number, last, number === null ? this.pointer() : null)
  }

  /**
   * Где мышь - для подписи к снимку и выбора дисплея. Не узнать (экран блокировки Windows) - не
   * беда: снимок важнее подписи.
   */
  private pointer(): { x: number; y: number } | null {
    try {
      return this.port.hand.cursor()
    } catch {
      return null
    }
  }

  /** Снимок сразу, без ожидания. */
  private async shoot(call: DeskCall, display: Display, said: string): Promise<ComputerAnswer> {
    return this.answer(call, await this.camera.now(display), said)
  }

  /**
   * Ответ со снимком - и запомнить снимок как то, что модель видела (ADR 0129). focus - точка
   * действия: о прокрутке говорится там, где модель работает (нет - где мышь).
   */
  private answer(call: DeskCall, look: Look, said: string, focus?: Point): ComputerAnswer {
    const at = this.pointer()
    const scroll = scrollNote(this.port.scrollAt, focus ?? at, look)

    this.memory.remember(
      call.key,
      { ...look.mark, frame: look.shot.frame, at: Date.now() },
      look.pixels,
    )

    return {
      picture: look.shot,
      text: [said, scroll, shotCaption(look, at ? toShot(look.shot.frame, at) : null)]
        .filter(Boolean)
        .join(' '),
    }
  }
}
