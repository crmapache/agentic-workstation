import type { VoiceCallView } from '@shared/voice'
import type { MarkPoint, WalkthroughPen, WalkthroughPanelView } from '@shared/walkthrough'

import type { Aim } from '../computer/computer-agent.types'
import { ComputerError, asComputerError } from '../computer/computer-error'
import type { Rect, Display } from '../computer/computer-geometry'
import { windowsChangedAt } from '../computer/computer-seen'
import type { Glance } from '../computer/computer-seen'
import type { Timer } from '../voice/call/utterances'
import type { WalkthroughCall } from './walkthrough-call'
import { boundedSpeech } from './walkthrough-call'
import { fitOnScreen } from './walkthrough-fit'
import type { ScreenSample } from './walkthrough-fit'
import { WalkthroughListen } from './walkthrough-listen'
import { boxOf, boxAnchors } from './walkthrough-marks'
import type { WalkthroughRemote } from './walkthrough-remote'
import { USER_HOLD_MAX_MS } from './walkthrough-stage'
import type { WalkthroughStage } from './walkthrough-stage'

/** Что показу нужно от Computer Use: снимок разговора, окна экрана, ввод человека, мышь ему. */
export type WalkthroughPorts = {
  computer: {
    aim: (key: string, pixels: readonly MarkPoint[]) => Aim
    glance: () => Glance
    quietMs: () => number | null
    /** Человек трогал мышь или клавиатуру после последнего снимка разговора. */
    touched: (key: string) => boolean
    handOver: (key: string) => void
  }
  stage: WalkthroughStage
  /** Пульт звонка сбоку экрана (ADR 0140): звонок, трубка и инструменты показа. */
  remote: WalkthroughRemote
  timer: Timer
  now: () => number
  /**
   * Мышь у человека и ИИ одна (Windows) - ИИ ждёт, пока человек её двигает. Своя стрелка ИИ (мак,
   * ADR 0139) - false: курсор рука одалживает на миг, движение человека ей не мешает.
   */
  sharesMouse?: boolean | undefined
  /** Окно IDE сейчас не в фокусе: звонок мог начаться, когда человек уже ушёл из IDE. */
  isAway?: (() => boolean) | undefined
  /** Пиксели области экрана: по ним подсветка прилегает к содержимому (ADR 0246). */
  sample?: ((display: Display, region: Rect) => Promise<ScreenSample>) | undefined
}

/** Ответ подсветки: не встала (почему; look - модели нужен свежий снимок) или встала в такт. */
export type MarkOutcome = { refusal: string; look: boolean } | { note: string }

/** Пока человек двигает мышь, ИИ ждёт: столько тишины значит «отпустил». */
export const USER_QUIET_MS = 1500

const HOLD_POLL_MS = 250

export const NOT_RUNNING =
  'No voice call is going in this chat. The user starts one with the voice button in the chat field or ' +
  'with /walkthrough; do not draw on the screen or wait for the user otherwise.'

const FINISHED =
  'The showing ended: the marks are gone and the IDE is back on this chat. Wrap up in a sentence ' +
  'or two. The voice call goes on while the user talks; when they say nothing for 5 seconds ' +
  'after your words, the IDE hangs up.'

const SPOKEN_OVER =
  'The user spoke over you before this action, so nothing was done. Listen to what they said.'

const unseenMarks = (count: number) =>
  `While you waited, the user drew ${count === 1 ? 'a mark' : `${count} marks`} and talked about it, so nothing was done. Call user_marks to see what they point at, then go on.`

const SKIPPED =
  'Your previous highlight was not shown: the windows under it changed before your words were spoken. '

const WILL_SHOW =
  'It appears when your earlier words have been spoken, and its say is spoken with it: do not repeat it in your text.'

/**
 * Показ Walkthrough (ADR 0134, 0135, 0140) в главном процессе: подсветка в такт голосу звонка,
 * вопросы и практика, инструменты человека и конец. Показ идёт внутри звонка с экраном: начинается
 * первой подсветкой, вопросом или практикой, кончается finish или молчанием на важный вопрос - а
 * звонок идёт дальше, трубку кладёт человек. Звонок один на IDE - и показ один.
 *
 * Подсветка - с фразой о том, что подсвечено: фраза встаёт во рот сразу за словами модели до
 * вызова, подсветка появляется, когда они прозвучали, и держится, пока звучит её фраза, - потом
 * следующая. Перебил человек - всё, что стояло в очереди до этого, не рисуется. Действие Computer
 * Use ждёт так же, и ещё - пока человек держит мышь или инструмент: он забрал управление на время.
 */
export class WalkthroughDesk {
  private queue: Promise<void> = Promise.resolve()
  /** Растёт, когда человек перебил: подсветки, вставшие в очередь раньше, уже не к месту. */
  private generation = 0
  private readonly notes = new Map<string, string>()
  private readonly listen: WalkthroughListen
  /** Разговор звонка с экраном, который идёт сейчас: его слушается пульт. */
  private active: string | null = null
  /** Разговор, в звонке которого идёт показ; нет показа - null. */
  private showingIn: string | null = null
  /** Окно IDE не в фокусе: человек в другом приложении. */
  private isAway = false

  constructor(private readonly ports: WalkthroughPorts) {
    this.listen = new WalkthroughListen({
      computer: ports.computer,
      isDrawing: () => ports.stage.isDrawing,
      endShow: (conversationId) => this.endShow(conversationId),
      timer: ports.timer,
    })
  }

  /**
   * Звонок с экраном в разговоре; не идёт - null. Ставит тот, кто знает звонки (walkthrough-wiring.ts):
   * голос поднимается позже Computer Use.
   */
  call: (conversationId: string) => WalkthroughCall | null = () => null

  /** Показ кончился - вернуть человека к чату (ADR 0135). Ставит тот, кто знает панели и окно. */
  backToChat: (conversationId: string) => void = () => undefined

  /**
   * Идёт ли в разговоре звонок с экраном: возврат к чату после Computer Use тогда молчит (ADR
   * 0130) - человек говорит с ИИ, а не ждёт его в чате.
   */
  inCall(conversationId: string): boolean {
    return this.call(conversationId) !== null
  }

  /**
   * Звонок с экраном начался: пульт слушает его, маркер человека - на весь звонок (ADR 0153), а
   * показа пока нет - его начнёт модель.
   */
  started(conversationId: string): void {
    this.active = conversationId
    this.ports.stage.open(conversationId)
    this.away(this.ports.isAway?.() ?? this.isAway)
  }

  /** Звонок поменялся (что делает): пульту. */
  viewed(call: VoiceCallView): void {
    if (call.conversationId !== this.active) return

    this.ports.remote.callChanged({ state: call.state, tool: call.tool })
  }

  /** Окно IDE ушло из фокуса или вернулось: пульт звонка виден, пока человек вне IDE. */
  away(isAway: boolean): void {
    this.isAway = isAway
    this.ports.remote.away(isAway)
  }

  /** Кнопка «положить трубку» на пульте. */
  hangUp(): WalkthroughPanelView {
    if (this.active) this.call(this.active)?.hangUp()

    return this.ports.remote.view()
  }

  /**
   * Подсветить область (углы - в пикселях последнего снимка Computer Use разговора) и сказать о
   * ней say. keep - рядом с прежними подсветками, иначе вместо них.
   */
  async highlight(
    conversationId: string,
    corners: [MarkPoint, MarkPoint],
    say: string,
    keep: boolean,
  ): Promise<MarkOutcome> {
    const call = this.call(conversationId)

    if (!call) return { refusal: NOT_RUNNING, look: false }

    const aim = this.ports.computer.aim(conversationId, corners)

    if ('refusal' in aim) return { refusal: aim.refusal, look: true }

    this.beginShow(conversationId, call)

    const { display } = aim
    const { sample } = this.ports
    const lit = await fitOnScreen(
      sample && ((region) => sample(display, region)),
      display.bounds,
      boxOf([aim.toScreen(corners[0]), aim.toScreen(corners[1])]),
    )
    const glance = this.ports.computer.glance()
    const { spoken: prior } = await this.spokenSoFar(call)
    const narration = call.say(say)
    const { generation } = this

    const isStale = () =>
      generation !== this.generation || this.call(conversationId)?.id !== call.id

    this.enqueue(async () => {
      if (isStale()) return

      if (!(await prior)) return this.spokenOver()

      // Звонок встал на паузу, когда слова уже прозвучали: подсветка ждёт продолжения (ADR 0150).
      await call.live()

      if (isStale()) return

      if (windowsChangedAt(glance, this.ports.computer.glance(), boxAnchors(lit.box))) {
        this.notes.set(conversationId, SKIPPED)

        return
      }

      this.ports.stage.light(display, lit, glance, keep)

      // Подсветка держится, пока звучит её фраза: следующая встанет после неё.
      if (!(await boundedSpeech(narration.spoken, this.ports.timer, call))) this.spokenOver()
    })

    return { note: `${this.takeNote(conversationId)}${WILL_SHOW}` }
  }

  /** Стереть подсветку и пометки в такт голосу: когда прозвучат слова перед вызовом. */
  async clear(conversationId: string): Promise<string | null> {
    const call = this.call(conversationId)

    if (!call) return NOT_RUNNING

    const { spoken: prior } = await this.spokenSoFar(call)

    this.enqueue(async () => {
      if ((await prior) && this.ports.stage.conversation === conversationId) this.ports.stage.wipe()
    })

    return null
  }

  /**
   * Перед действием Computer Use (ComputerRuntime.beforeAct): дождаться слов модели перед ним и
   * подсветок до него, потом - пока человек отпустит мышь и отложит инструмент, и стереть метки:
   * экран сейчас поменяется. Человек перебил - действие не идёт.
   */
  async beforeAct(conversationId: string, signal: AbortSignal): Promise<void> {
    const call = this.call(conversationId)

    if (!call) return

    const isSpoken = await abortable((await this.spokenSoFar(call)).spoken, signal)

    await abortable(
      this.queue.then(() => true),
      signal,
    )

    if (!isSpoken) {
      this.spokenOver()
      throw new ComputerError('interrupted', SPOKEN_OVER)
    }

    await this.whileUserHolds(conversationId, signal)
    // Звонок на паузе: рука не действует до продолжения (ADR 0150).
    await abortable(call.live(), signal)

    const { stage } = this.ports

    if (stage.conversation !== conversationId) return

    // Человек показал и сказал, о чём, пока действие ждало: оно решено без его пометок - модели
    // сначала посмотреть их. Отказ - один: пометки считаются увиденными, следующее действие идёт.
    const { unseen } = stage

    if (unseen > 0) {
      stage.markSeen()
      throw new ComputerError('interrupted', unseenMarks(unseen))
    }

    stage.wipe()
  }

  /** Практика «попробуй сам»: договорить просьбу, отдать мышь и ждать шага человека. */
  async waitForUser(
    conversationId: string,
    limitMs: number,
    signal?: AbortSignal,
  ): Promise<string> {
    const call = this.call(conversationId)

    if (!call) return NOT_RUNNING

    this.beginShow(conversationId, call)

    if (!(await abortable((await this.spokenSoFar(call)).spoken, signal))) return SPOKEN_OVER

    return this.listen.forStep(conversationId, call, limitMs, signal)
  }

  /**
   * Вопрос человеку (ADR 0135): звучит своим ходом голоса после слов модели перед ним, молчание -
   * согласие, у важного вопроса - повтор и конец показа (звонок идёт дальше, ADR 0140). Ответ -
   * что случилось, словами для модели.
   */
  async ask(
    conversationId: string,
    question: { text: string; critical: boolean },
    signal?: AbortSignal,
  ): Promise<string> {
    const call = this.call(conversationId)

    if (!call) return NOT_RUNNING

    this.beginShow(conversationId, call)

    // Мерка нужна, чтобы слова модели перед вопросом успели встать во рот раньше него.
    await abortable(call.speechSoFar(), signal)

    return this.listen.forAnswer(conversationId, call, question, signal)
  }

  /** Реплика человека, пока показ его ждёт: она - ответ ожидания. Забрал - true. */
  intercept(conversationId: string, text: string): boolean {
    return this.listen.intercept(conversationId, text, () => this.drawn(conversationId))
  }

  /** Сколько пометок человек нарисовал к реплике: она уходит модели с этим числом. */
  drawn(conversationId: string): number {
    const { stage } = this.ports

    return stage.conversation === conversationId ? stage.takeDrawn() : 0
  }

  /** Пометки человека на экране - инструменту user_marks; нет их или звонка с экраном - null. */
  userMarks(conversationId: string): ReturnType<WalkthroughStage['lookAt']> {
    const { stage } = this.ports

    return this.call(conversationId) && stage.conversation === conversationId
      ? stage.lookAt()
      : null
  }

  /** Человек взял или отложил инструмент на пульте или в полосе звонка. */
  pick(pen: WalkthroughPen | null): WalkthroughPanelView {
    this.ports.stage.pick(pen)

    return this.ports.remote.view()
  }

  /** Человек нарисовал пометку (точки экрана). */
  stroke(pen: WalkthroughPen, points: MarkPoint[]): void {
    this.ports.stage.draw(pen, points)
  }

  /** Кнопка «стереть» на пульте. */
  erase(): WalkthroughPanelView {
    this.ports.stage.erase()

    return this.ports.remote.view()
  }

  panelView(): WalkthroughPanelView {
    return this.ports.remote.view()
  }

  /**
   * Договорить и кончить показ: метки и инструменты уходят, IDE возвращает человека к чату, звонок
   * идёт дальше (ADR 0140), пока человек говорит: его тишину после слов модели звонок считает
   * концом разговора (ADR 0151). Человек перебил последние слова («подожди, ещё вопрос») - показ
   * остаётся.
   */
  async finish(conversationId: string, signal?: AbortSignal): Promise<string> {
    const call = this.call(conversationId)

    if (!call) return NOT_RUNNING

    if (!(await abortable((await this.spokenSoFar(call)).spoken, signal))) {
      return 'The user spoke over your last words, so the showing goes on. Listen to what they said.'
    }

    this.endShow(conversationId)

    return FINISHED
  }

  /**
   * Звонок с экраном кончился - по любой причине: показ, ожидание человека и пульт уходят (пульт на
   * экране сначала скажет, что звонок кончился). IDE выходит вперёд с этим чатом, если человек был
   * вне IDE или шёл показ; выход IDE и закрытый разговор - возвращать некуда.
   */
  ended(conversationId: string, reason: string): void {
    const wasShowing = this.showingIn === conversationId

    if (wasShowing) this.showingIn = null

    if (this.active === conversationId) {
      this.active = null
      this.ports.remote.callEnded()
    }

    if (this.ports.stage.conversation === conversationId) this.ports.stage.close()

    this.listen.ended(conversationId)
    this.notes.delete(conversationId)

    const hasPlace = reason !== 'shutdown' && reason !== 'conversationGone'

    if (hasPlace && (wasShowing || this.isAway)) this.backToChat(conversationId)
  }

  dispose(): void {
    this.ports.stage.close()
    this.listen.ended(null)
  }

  /**
   * Показ начинается первой подсветкой, вопросом или практикой (ADR 0140): пульт встаёт и над
   * IDE, реплики уходят модели с пометкой показа. Сцена обычно открыта с начала звонка (ADR 0153).
   */
  beginShow(conversationId: string, call = this.call(conversationId)): void {
    if (!call || this.showingIn === conversationId) return

    const { stage, remote } = this.ports

    this.showingIn = conversationId
    if (stage.conversation !== conversationId) stage.open(conversationId)
    remote.showing(true)
    call.showing(true)
  }

  /**
   * Показ кончился (finish или молчание на важный вопрос), а звонок - нет: метки и ожидание
   * человека уходят, маркер остаётся на пульте (ADR 0153), IDE выходит вперёд с этим чатом (ADR
   * 0135).
   */
  private endShow(conversationId: string): void {
    const wasShowing = this.showingIn === conversationId

    if (wasShowing) {
      this.showingIn = null
      this.ports.stage.reset()
      this.ports.remote.showing(false)
    }

    this.listen.ended(conversationId)
    this.notes.delete(conversationId)
    this.call(conversationId)?.showing(false)

    if (wasShowing) this.backToChat(conversationId)
  }

  /**
   * Пока человек показывает сам (инструмент в руке, свежая пометка) или двигает общую с ИИ мышь,
   * ИИ ждёт - но не дольше USER_HOLD_MAX_MS. Своя стрелка ИИ движения человека не ждёт.
   */
  private async whileUserHolds(conversationId: string, signal: AbortSignal): Promise<void> {
    const { computer, stage, now, sharesMouse = true } = this.ports
    const started = now()
    const holds = () =>
      stage.isDrawing ||
      (sharesMouse &&
        computer.touched(conversationId) &&
        (computer.quietMs() ?? USER_QUIET_MS) < USER_QUIET_MS)

    while (holds() && now() - started <= USER_HOLD_MAX_MS) {
      await abortable(
        new Promise<void>((resolve) => this.ports.timer(resolve, HOLD_POLL_MS)),
        signal,
      )
    }

    // Инструмент забыт в руке - отложить: окно меток ловит мышь, и клик ИИ попал бы в него.
    if (stage.inHand) stage.pick(null)
  }

  /** Человек перебил: всё, что стояло в очереди показа до этого, - не рисовать. */
  private spokenOver(): void {
    this.generation += 1
  }

  /**
   * Прозвучит ли сказанное до этой минуты - но не дольше SPEECH_WAIT_MAX_MS. Сама мерка - после
   * того, как лента показала идущий инструмент: текст перед ним уже во рту. Обёртка, а не голое
   * обещание: async склеил бы его, и вызывающий ждал бы сам голос, а не мерку.
   */
  private async spokenSoFar(call: WalkthroughCall): Promise<{ spoken: Promise<boolean> }> {
    const { spoken } = await call.speechSoFar()

    return { spoken: boundedSpeech(spoken, this.ports.timer, call) }
  }

  private enqueue(job: () => Promise<void>): void {
    this.queue = this.queue.then(job).catch((error: unknown) => {
      console.warn('[walkthrough] a highlight failed:', error)
    })
  }

  private takeNote(conversationId: string): string {
    const note = this.notes.get(conversationId) ?? ''

    this.notes.delete(conversationId)

    return note
  }
}

/** Обещание или обрыв вызова: Stop, конец хода, отмена провайдером. */
const abortable = <T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> => {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(asComputerError(signal))

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(asComputerError(signal))

    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}
