import type { CapsuleAsk, CapsuleSecret } from '@shared/computer'

import { isSameAsk } from './computer-ask'
import type {
  DeskCall,
  DeskStep,
  DeskTurn,
  DeskView,
  DeskWork,
  DeskClock,
  DeskOwner,
  DeskHolder,
} from './computer-desk.types'
import { abortReason, ComputerError, asComputerError } from './computer-error'
import { HOLD_IDLE_MS, SCREEN_REST_MS } from './computer.constants'
import { LIVE_CLOCK } from './desk-clock'
import { DeskTickets } from './desk-tickets'
import { deskViewOf } from './desk-view'
import { busy, ENDED, PAUSED, STOPPED, TURNED_OFF } from './desk-words'
import { PauseGate } from './pause-gate'
import { ScreenConsent } from './screen-consent'
import type { ConsentPorts } from './screen-consent'
import { ScreenGrip } from './screen-grip'

/**
 * Компьютер один, мышь одна (ADR 0057): его держит один разговор за раз, вызовы идут по
 * одному. Держит, пока работает: минуту без вызовов - отпускает. Экран человека при этом занят
 * меньше (ADR 0253): его берёт действие, а не взгляд, и отпускает мысль дольше SCREEN_REST_MS,
 * работа мимо экрана (stepped) и последний шаг (done) - капсула и стрелка ИИ уходят, а снимок
 * модели ещё годится, если человек ничего не нажимал. Пока разговор ждёт ответа человека (ADR
 * 0159), компьютер за ним, и капсула говорит, что его ждут. Человек в
 * капсуле ставит паузу (идущее действие обрывается, следующий вызов ждёт продолжения) и
 * останавливает (разговор узнаёт об этом и больше компьютер не берёт, пока его не попросят).
 * Пауза звонка (ADR 0150) держит вызовы своего разговора так же, но живёт со звонком: конец хода и
 * простой её не снимают.
 *
 * Первое действие разговора за ход ждёт, пока человек даст экран (ADR 0322, ScreenConsent): капсула
 * спрашивает, мышь и окна стоят. Взял мышь посреди работы - она замирает (personActs) и идёт дальше.
 *
 * У каждого вызова свой билет: остановка, конец разговора и выключение коннектора обрывают
 * билеты сразу - и идущий вызов, и ждущий паузы, и стоящий в очереди. Иначе разбуженный вызов
 * пошёл бы работать уже без капсулы, и остановить его было бы нечем.
 */
export class ComputerDesk {
  private holder: DeskHolder | null = null
  private isPaused = false
  /** Разговор, чей звонок на паузе (ADR 0150): его вызовы ждут, пока звонок не продолжится. */
  private callHeld: string | null = null
  private isWorking = false
  /** Шаг, который идёт, - строка капсулы, пока рука действует. */
  private step: DeskStep | null = null
  /** Последняя законченная фраза модели после шага - строка капсулы, пока она думает. */
  private said: string | null = null
  /** Чего разговор, держащий компьютер, ждёт от человека (ADR 0159); null - ничего. */
  private asking: CapsuleAsk | null = null
  /** Вопрос хранилища к держащему разговору (ADR 0173): ждёт его вызов, кнопки - в капсуле. */
  private secret: CapsuleSecret | null = null
  /** Сколько раз ставили паузу: снимок, сделанный до паузы, - уже не правда об экране. */
  private pauseCount = 0
  /**
   * Сколько раз стол отпускал компьютер (минута простоя, конец хода, Stop, конец разговора): после
   * этого человек мог работать сам, и снимок, сделанный раньше, - тоже не правда об экране.
   */
  private letGoCount = 0
  private action: AbortController | null = null
  private readonly tickets = new DeskTickets()
  /** Вызовы, которые ждут, пока человек продолжит. */
  private readonly gate: PauseGate
  /** Что сказать разговору на следующем вызове вместо ответа: Stop между вызовами. */
  private notices = new Map<string, string>()
  private idleTimer: unknown = null
  private tail: Promise<unknown> = Promise.resolve()
  /** Занят ли экран человека прямо сейчас (ADR 0253). */
  private readonly grip: ScreenGrip
  /** Просьба об экране (ADR 0322); нет - экран не спрашивают (проверки). */
  private readonly consent: ScreenConsent | null
  /** Человек взял мышь или клавиатуру посреди работы: вызов ждёт, пока он отпустит. */
  private isPersonActing = false
  /** Когда кончился последний вызов: работа модели, начатая раньше, - не её следующий шаг. */
  private endedAt = 0

  constructor(
    private readonly onView: (view: DeskView | null) => void,
    private readonly clock: DeskClock = LIVE_CLOCK,
    /**
     * Экран у разговора и между шагами: в звонке идёт показ (ADR 0134), человек смотрит на экран, и
     * стрелка ИИ не мигает, пока тот говорит.
     */
    private readonly keepsScreen: (key: string) => boolean = () => false,
    consent?: ConsentPorts,
  ) {
    this.consent = consent ? new ScreenConsent(consent, clock, () => this.changed()) : null
    this.gate = new PauseGate(clock)
    this.grip = new ScreenGrip(clock, () => this.changed())
  }

  /**
   * Что показывает капсула (deskViewOf); экран свободен - null, даже если разговор ещё работает (ADR
   * 0253). Вопрос к человеку виден и на свободном экране - но только от того, кто на нём действовал.
   */
  view(): DeskView | null {
    const { holder, secret, asking: ask, step, said, isWorking, isPersonActing } = this

    if (!holder) return null

    const permit = this.consent?.permitOf(holder.key) ?? null
    const isAsking = holder.hasActed && (secret !== null || ask !== null)

    if (!permit && !this.grip.isHeld && !this.isPaused && !isAsking) return null

    const isPaused = this.isPausedFor(holder.key)

    return deskViewOf({ permit, ask, secret, isPaused, isPersonActing, isWorking, step, said })
  }

  /**
   * Вызов держащего разговора ждёт ответа на вопрос хранилища (ADR 0173) или уже нет (null):
   * капсула показывает его с кнопками ответа. Чужой разговор - ничего не меняется.
   */
  secretAsked(key: string, secret: CapsuleSecret | null): void {
    if (this.holder?.key !== key || this.secret === secret) return

    this.secret = secret
    this.changed()
  }

  /**
   * Разговор, держащий компьютер, встал на вопросе к человеку или получил ответ (null), ADR 0159.
   * Пока ждёт, простой компьютер не отпускает: капсула погасла бы через минуту, и человек так и не
   * узнал бы, что его ждут. Чужой разговор или тот же вопрос - ничего не меняется.
   */
  asked(key: string, ask: CapsuleAsk | null): void {
    if (this.holder?.key !== key || isSameAsk(this.asking, ask)) return

    this.asking = ask

    if (!this.isWorking) this.armIdle()

    this.changed()
  }

  /**
   * Модель разговора сказала фразу (лента его ответа): капсула покажет её, пока модель думает
   * до следующего шага. Чужой разговор или та же фраза - ничего не меняется.
   */
  heard(key: string, text: string): void {
    if (this.holder?.key !== key || this.said === text) return

    this.said = text
    this.changed()
  }

  /** Чей разговор держит компьютер (ключ вызова); свободен - null. */
  get holding(): string | null {
    return this.holder?.key ?? null
  }

  /** Чья работа на компьютере: провайдер и проект; свободен - null. */
  get owner(): DeskOwner | null {
    return this.holder?.owner ?? null
  }

  /** Мышь сейчас у ИИ: стрелка ИИ на виду. Вопрос к человеку и пауза - мышь у человека. */
  get isActing(): boolean {
    return (
      this.holder !== null &&
      this.grip.isHeld &&
      !this.isPersonActing &&
      !this.isPausedFor(this.holder.key)
    )
  }

  /** Ответ на просьбу об экране (ADR 0322) кнопкой капсулы или с телефона. */
  answerPermit(isAllowed: boolean): void {
    this.consent?.answer(isAllowed)
  }

  /**
   * Человек взял мышь или клавиатуру посреди работы разговора (true) и отпустил (false), ADR 0322:
   * капсула говорит, что ИИ ждёт, стрелка ИИ уходит, живая картинка стоит.
   */
  personActs(key: string, isOn: boolean): void {
    if (this.isPersonActing === isOn || (isOn && this.holder?.key !== key)) return

    this.isPersonActing = isOn
    this.changed()
  }

  /**
   * Модель разговора начала следующий шаг (лента его ответа, ADR 0253). Пишет вызов Computer -
   * экран ждёт его; взялась за другое (команда, файл, браузер) - экран ей не нужен, он свободен
   * сразу. Чужой разговор, идущий вызов и шаг, начатый до конца последнего вызова, - не в счёт.
   */
  stepped(key: string, turn: DeskTurn): void {
    if (this.holder?.key !== key || this.tickets.has(key) || this.isPaused) return
    if (turn.startedAt < this.endedAt || this.keepsScreen(key)) return

    if (turn.isOnScreen) this.grip.linger(SCREEN_REST_MS)
    else if (this.grip.isHeld) {
      this.grip.drop()
      this.changed()
    }
  }

  /**
   * Модель сказала, что этот вызов - последний (done, ADR 0253): экран человека свободен сразу, и
   * компьютер может взять другой разговор. Понадобится ещё - следующий вызов возьмёт его снова.
   * Ответ - отдан ли экран: идущий рядом вызов и пауза человека его держат.
   */
  done(key: string): boolean {
    if (this.holder?.key !== key || this.tickets.has(key) || this.isPaused) return false

    this.holder.isLocking = false
    this.grip.drop()
    this.changed()

    return true
  }

  /** Держит ли отправку код у того, чей вызов сейчас идёт (ADR 0247); свободен - нет. */
  get guardsSends(): boolean {
    return this.holder?.guardsSends ?? false
  }

  /** Сколько раз человек ставил паузу - по нему агент узнаёт снимки, сделанные до неё. */
  get pauses(): number {
    return this.pauseCount
  }

  /** Сколько раз стол отпускал компьютер - по нему агент узнаёт снимки, сделанные до перерыва. */
  get letGos(): number {
    return this.letGoCount
  }

  /**
   * Сделать работу от имени разговора: по очереди с другими вызовами, при паузе - дождаться
   * продолжения. Сигнал работы обрывается отменой вызова, паузой, остановкой и концом
   * разговора - с причиной.
   */
  async run<T>(call: DeskCall, work: DeskWork<T>): Promise<T> {
    this.admit(call)

    const ticket = this.tickets.give(call.key)
    const signal = call.signal ? AbortSignal.any([call.signal, ticket.signal]) : ticket.signal
    const turn = this.tail.then(() => this.runNow(call, signal, work))

    this.tail = turn.catch(() => undefined)

    try {
      return await turn
    } finally {
      this.tickets.take(ticket)
    }
  }

  pause(): void {
    if (!this.holder || this.isPaused) return

    this.isPaused = true
    this.pauseCount += 1
    this.clock.clearTimeout(this.idleTimer)
    this.grip.take()
    this.action?.abort(abortReason('paused', PAUSED))
    this.changed()
  }

  resume(): void {
    if (!this.isPaused) return

    this.isPaused = false
    this.gate.open()
    this.armIdle()
    this.changed()
  }

  /**
   * Звонок разговора key встал на паузу (ADR 0150) или продолжился (null): его идущее действие
   * обрывается, следующие вызовы ждут, как на паузе капсулы. Снимает её только звонок.
   */
  holdFor(key: string | null): void {
    if (this.callHeld === key) return

    this.callHeld = key

    if (key !== null && this.holder?.key === key) {
      this.pauseCount += 1
      this.action?.abort(abortReason('paused', PAUSED))
    }

    if (key === null) this.gate.open()

    this.changed()
  }

  /**
   * Остановка человеком. Идущий или ждущий вызов узнаёт о ней сам; если разговор был между
   * вызовами - узнает следующий, один раз. Компьютер свободен.
   */
  stop(): void {
    if (!this.holder) return

    const { key } = this.holder

    if (!this.tickets.has(key)) this.notices.set(key, STOPPED)

    this.tickets.cut(key, abortReason('stopped', STOPPED))
    this.consent?.forget(key)
    this.free()
  }

  /** Процесс разговора кончился: его вызовы обрываются, компьютер он больше не держит. */
  release(key: string): void {
    this.tickets.cut(key, abortReason('cancelled', ENDED))
    this.consent?.forget(key)

    if (this.holder?.key === key) this.free()
  }

  /**
   * Работа разговора встала (ход кончился, фоновых агентов нет): компьютер свободен и капсула
   * уходит сразу, а не через минуту простоя. Вызов разговора ещё идёт - капсула ждёт его. Разрешение
   * на экран кончилось вместе с работой: следующая спросит заново (ADR 0322).
   */
  idle(key: string): void {
    this.consent?.forget(key)
    if (this.holder?.key === key && !this.tickets.has(key)) this.free()
  }

  endConversation(key: string): void {
    this.notices.delete(key)
    this.release(key)
  }

  /** Коннектор выключили или IDE выходит: всё обрывается молча. */
  dispose(): void {
    this.tickets.cut(null, abortReason('cancelled', TURNED_OFF))
    this.notices.clear()
    this.free()
  }

  /** Сразу при вызове и в его очередь: остановленному - его новость, чужому - «занято». */
  private admit(call: DeskCall): void {
    const notice = this.notices.get(call.key)

    if (notice) {
      this.notices.delete(call.key)
      throw new ComputerError('stopped', notice)
    }

    if (this.holder?.isLocking && this.holder.key !== call.key) {
      throw new ComputerError('busy', busy(this.holder.label))
    }
  }

  private async runNow<T>(call: DeskCall, signal: AbortSignal, work: DeskWork<T>): Promise<T> {
    // Пока вызов ждал очереди, его могли оборвать, компьютер мог взять другой разговор.
    if (signal.aborted) throw asComputerError(signal)

    this.admit(call)
    this.hold(call)
    this.clock.clearTimeout(this.idleTimer)
    this.changed()

    const isJustAllowed = await this.permitted(call, signal)

    this.takeScreen(call)
    this.changed()

    const pausedMs = await this.untilResumed(call.key, signal).catch((error: unknown) => {
      // Вызов так и не начался (отмена, потолок паузы): экран и компьютер ждут следующего как обычно.
      if (this.holder?.key === call.key) this.armIdle()

      throw error
    })

    const action = new AbortController()
    const working = AbortSignal.any([signal, action.signal])

    this.action = action
    this.isWorking = true
    this.takeScreen(call)
    this.step = call.step
    // Фраза была про этот шаг: после него модель думает заново, и старая уже не про то.
    this.said = null
    this.changed()

    try {
      return await work(working, pausedMs, isJustAllowed)
    } catch (error) {
      throw working.aborted ? asComputerError(working) : error
    } finally {
      this.action = null
      this.isWorking = false
      this.isPersonActing = false
      this.step = null
      this.endedAt = Date.now()

      if (this.holder?.key === call.key) this.armIdle()

      this.changed()
    }
  }

  /**
   * Компьютер - этому разговору. Экран берёт действие; взгляд его не берёт, но посреди работы и не
   * отпускает. Сменился разговор - его снимки сделаны до чужой работы: счёт отпусканий растёт.
   */
  private hold(call: DeskCall): void {
    const before = this.holder?.key === call.key ? this.holder : null

    if (this.holder && !before) this.letGo()

    const isAct = call.looks !== true

    this.holder = {
      key: call.key,
      label: call.label,
      owner: call.owner,
      guardsSends: call.guardsSends === true,
      hasActed: isAct || before?.hasActed === true,
      isLocking: isAct || before?.isLocking === true,
    }
  }

  /**
   * Действию нужен экран человека: первому за ход - его согласие (ADR 0322), взгляду - ничего. Ответ -
   * спрашивали ли только что. Отказ - компьютер свободен, и чужой разговор его может взять.
   */
  private async permitted(call: DeskCall, signal: AbortSignal): Promise<boolean> {
    if (call.looks === true || !this.consent) return false

    try {
      return await this.consent.ask(call, signal)
    } catch (error) {
      if (this.holder?.key === call.key) this.free()

      throw error
    }
  }

  /** Дождаться конца паузы, если она стоит; сколько простоял вызов. Оборвали - отказ с причиной. */
  private async untilResumed(key: string, signal: AbortSignal): Promise<number> {
    if (!this.isPausedFor(key)) return 0

    const from = Date.now()

    // Пауза могла прийти снова, пока вызов ждал продолжения.
    while (this.isPausedFor(key)) await this.gate.wait(signal, this.isPaused)

    // Разбудила не кнопка Resume, а остановка или конец разговора.
    if (signal.aborted) throw asComputerError(signal)

    return Date.now() - from
  }

  /** Действию экран нужен всегда; взглядом занятый экран не отпускается, а свободный не берётся. */
  private takeScreen(call: DeskCall): void {
    if (call.looks !== true || this.grip.isHeld) this.grip.take()
  }

  private isPausedFor(key: string): boolean {
    return this.isPaused || this.callHeld === key
  }

  private free(): void {
    this.letGo()
    this.isPaused = false
    this.gate.open()
    this.changed()
  }

  /** Разговор компьютер больше не держит: его вопросы, слова и экран - с ним. */
  private letGo(): void {
    if (this.holder) this.letGoCount += 1

    this.holder = null
    this.step = null
    this.said = null
    this.asking = null
    this.secret = null
    this.grip.drop()
    this.clock.clearTimeout(this.idleTimer)
  }

  /** Вызов кончился: экран ждёт следующего шага недолго, компьютер - до минуты простоя. */
  private armIdle(): void {
    this.clock.clearTimeout(this.idleTimer)

    if (this.isPaused) return

    // Ждёт человека: компьютер за разговором, но мышь ИИ больше не нужна (ADR 0159, 0253).
    if (this.asking) return this.grip.drop()

    const key = this.holder?.key

    this.grip.linger(key && this.keepsScreen(key) ? HOLD_IDLE_MS : SCREEN_REST_MS)
    this.idleTimer = this.clock.setTimeout(() => {
      if (!this.isWorking && !this.isPaused) this.free()
    }, HOLD_IDLE_MS)
  }

  private changed(): void {
    this.onView(this.view())
  }
}
