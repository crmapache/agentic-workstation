import { basename } from 'node:path'

import { app, BrowserWindow } from 'electron'

import { computerWaitOf } from '@shared/computer'
import type { CapsuleView, ComputerWait, CapsuleAction, ComputerState } from '@shared/computer'
import type { Conversation } from '@shared/conversation'
import type { VoiceCallEnd, VoiceCallView } from '@shared/voice'
import type {
  MarkPoint,
  WalkthroughPen,
  WalkthroughMarksView,
  WalkthroughPanelView,
} from '@shared/walkthrough'

import { IS_WINDOWS } from '../platform'
import { liveTimer } from '../live-view/live-view.types'
import { SECRET_ACTIONS } from '../secrets/secret-ask'
import type { SecretQuestion } from '../secrets/secret-ask'
import { WalkthroughDesk } from '../walkthrough/walkthrough-desk'
import type { WalkthroughDial } from '../walkthrough/walkthrough-dial'
import { WalkthroughPanel } from '../walkthrough/walkthrough-panel'
import { WalkthroughRemote } from '../walkthrough/walkthrough-remote'
import { WalkthroughStage } from '../walkthrough/walkthrough-stage'
import { WalkthroughWindow } from '../walkthrough/walkthrough-window'
import { macScrollAt } from './ax-scroll'
import { macInput } from './cg-events'
import { macWitness } from './cg-scene'
import { AccessWatch } from './computer-access'
import { ComputerAgent } from './computer-agent'
import { capsuleAskOf } from './computer-ask'
import { capsuleOf, capsuleOwnerOf, endsScreenWork } from './computer-call'
import type { CapsuleOwners } from './computer-call'
import { ComputerCapsule } from './computer-capsule'
import { ComputerDesk } from './computer-desk'
import type { DeskTurn } from './computer-desk.types'
import { LIVE_MOTION, ComputerHand } from './computer-hand'
import { PLATFORM_KEYMAP } from './computer-keys'
import { ComputerLive } from './computer-live'
import { screenLivePort } from './computer-live-port'
import { withPointer, ComputerPointer } from './computer-pointer'
import { ComputerPointerWindow } from './computer-pointer-window'
import { grabRegion, displayAtCursor } from './computer-screen'
import { FrontReturn } from './front-window'
import { macFront } from './mac-front'
import { macKeys } from './mac-keys'
import { isWatchingScreen } from './person-watch'
import { systemCursor } from './system-cursor'
import { systemFileGuard } from './system-file-guard'
import { windowsFront } from './win-front'
import { windowsInput } from './win-input'
import { windowsKeys } from './win-keys'
import { windowsWitness } from './win-scene'

/**
 * Computer Use в IDE (ADR 0057): один стол и одна рука на всю машину, капсула, стрелка ИИ (ADR
 * 0079) и разрешения macOS. Разрешения перечитываются, когда человек возвращается в IDE, - выдают
 * их в Системных настройках, и macOS о выдаче не сообщает.
 */
export class ComputerRuntime {
  readonly agent: ComputerAgent
  /**
   * Показ Walkthrough (ADR 0134): метки поверх экрана по снимкам этого же Computer Use и такт его
   * действий с голосом звонка.
   */
  readonly walkthrough: WalkthroughDesk
  /** Звонок с экраном по скиллу walkthrough (ADR 0142): ручку ставит связка показа вслед за голосом. */
  readonly dial: WalkthroughDial = { start: null }
  /** Окно меток показа: накладное, как капсула и стрелка, и так же не попадает в снимок модели. */
  private readonly marks: WalkthroughWindow
  /** Пульт звонка с инструментами человека в показе (ADR 0135, 0140): тоже накладной и вне снимков. */
  private readonly panel: WalkthroughPanel
  /** Пульт глазами показа: стоит ли он сейчас - тогда и капсула звонка (ADR 0150). */
  private readonly remote: WalkthroughRemote
  private readonly desk: ComputerDesk
  private readonly capsule: ComputerCapsule
  private readonly pointerWindow: ComputerPointerWindow
  private readonly pointer: ComputerPointer
  private readonly access: AccessWatch
  /** Звонок с компьютера (ADR 0150): его пауза держит Computer Use, кнопки - в капсуле. */
  private call: VoiceCallView | null = null
  /** Карточка вопроса хранилища, который сейчас в капсуле (ADR 0173): её кнопки жмёт капсула. */
  private secretItem: string | null = null
  /** Окно человека: после работы ИИ снова впереди (ADR 0322). Порты ставит computer-chats. */
  readonly front = new FrontReturn(IS_WINDOWS ? windowsFront : macFront)
  /** Живая картинка экрана, пока ИИ на нём действует (ADR 0310): окну, телефону и записи. */
  readonly live: ComputerLive
  /** Капсула поменялась: телефону - новое состояние экрана (ADR 0259). Ставит проводка IDE. */
  onCapsule: (() => void) | null = null

  constructor(rendererUrl: string | undefined, changed: () => void) {
    this.access = new AccessWatch(changed)

    const input = IS_WINDOWS ? windowsInput : macInput

    this.capsule = new ComputerCapsule(rendererUrl)
    this.marks = new WalkthroughWindow(rendererUrl)
    this.panel = new WalkthroughPanel(rendererUrl)
    this.pointerWindow = new ComputerPointerWindow(rendererUrl)
    this.pointer = new ComputerPointer({
      cursor: () => input.cursor(),
      system: systemCursor(),
      mark: this.pointerWindow,
      // Мак: своя стрелка ИИ, курсор человека рука одалживает на миг нажатия (ADR 0139).
      isSeparate: input.borrow !== undefined,
    })
    this.live = new ComputerLive(screenLivePort(() => this.desk, this.pointer))
    // Мышь у ИИ, пока его работа занимает экран (ADR 0253); на паузе и на вопросе она у человека.
    // В показе стрелка стоит и между шагами: человек смотрит на экран, а ИИ говорит.
    this.desk = new ComputerDesk(
      () => {
        this.showCapsule()
        this.pointer.setActive(this.desk.isActing)
        this.live.sync()
      },
      undefined,
      (key) => this.isShowing(key),
      {
        isNeeded: (key) => !this.isShowing(key),
        quietMs: () => this.agent.quietMs(),
        isWatching: isWatchingScreen,
        isHovered: () => this.capsule.isHovered(),
        asked: () => this.screenAsked(),
      },
    )
    // Снимок без своих окон: капсулы, стрелки ИИ, меток показа и пульта звонка.
    const hiddenFromShot = <T>(shoot: () => Promise<T>) =>
      this.capsule.hiddenFromShot(() =>
        this.pointerWindow.hiddenFromShot(() =>
          this.marks.hiddenFromShot(() => this.panel.hiddenFromShot(shoot)),
        ),
      )
    // Отправку людям код держит только у поручения без человека (ADR 0247): спрашивает стол.
    const hand = new ComputerHand(
      withPointer(input, this.pointer),
      LIVE_MOTION,
      PLATFORM_KEYMAP,
      () => this.desk.guardsSends,
    )

    this.agent = new ComputerAgent({
      desk: this.desk,
      hand,
      files: systemFileGuard(hand, input.elementAt),
      // Каждый вызов - свежие разрешения: человек мог снять их посреди работы, а macOS тогда
      // молча выбрасывает события, и рука думала бы, что действует.
      access: () => this.recheck(),
      passThrough: (isOn) => this.capsule.passThrough(isOn),
      covers: (point) => this.capsule.covers(point),
      hiddenFromShot,
      witness: IS_WINDOWS ? windowsWitness : macWitness,
      keys: IS_WINDOWS ? windowsKeys : macKeys,
      front: this.front,
      scrollAt: IS_WINDOWS ? undefined : macScrollAt,
      finished: (key) => this.finished(key),
      beforeAct: (key, signal) => this.walkthrough.beforeAct(key, signal),
    })
    // Пульт встал или ушёл - капсула звонка за ним (ADR 0150).
    const remote = new WalkthroughRemote({
      panel: {
        show: (display, view) => {
          this.panel.show(display, view)
          this.showCapsule()
        },
        hide: () => {
          this.panel.hide()
          this.showCapsule()
        },
      },
      displayAtCursor,
      timer: liveTimer,
    })

    this.remote = remote

    this.walkthrough = new WalkthroughDesk({
      computer: this.agent,
      sharesMouse: input.borrow === undefined,
      stage: new WalkthroughStage({
        windows: { marks: this.marks, panel: remote },
        glance: () => this.agent.glance(),
        displayAtCursor,
        timer: liveTimer,
        now: () => Date.now(),
      }),
      remote,
      timer: liveTimer,
      now: () => Date.now(),
      // Накладки фокус не берут: нет окна в фокусе - человек вне IDE.
      isAway: () => BrowserWindow.getFocusedWindow() === null,
      // Подсветка прилегает к содержимому (ADR 0246): область вокруг рамки модели - в полной плотности.
      sample: (display, region) => hiddenFromShot(() => grabRegion(display, region)),
    })

    // Окна-накладки фокус не берут: фокус и его потеря - это окно IDE. Пульт звонка виден, пока
    // человек вне IDE (ADR 0140).
    app.on('browser-window-focus', () => {
      this.recheck()
      this.walkthrough.away(false)
    })
    app.on('browser-window-blur', () => this.walkthrough.away(true))
  }

  /** Мышь сейчас у ИИ: нажатие в окне IDE может быть его, а не человека. */
  readonly isActing = (): boolean => this.desk.isActing

  state(): ComputerState {
    return this.access.value
  }

  /** Перечитать разрешения; поменялись - окну новое состояние коннекторов. */
  recheck(): ComputerState {
    return this.access.recheck()
  }

  /** Чей разговор держит компьютер (ключ вызова); свободен - null. */
  get holding(): string | null {
    return this.desk.holding
  }

  capsuleView(): CapsuleView | null {
    return this.capsule.view()
  }

  /**
   * Звонок поменялся или кончился (null): пауза звонка с компьютера держит Computer Use его
   * разговора, капсула - его кнопки (ADR 0150). Звонок с телефона Computer Use не держит: у него
   * своя пауза - погасший экран телефона.
   */
  callChanged(call: VoiceCallView | null): void {
    const wasPaused = this.call?.state === 'paused'

    this.call = call?.origin === 'desktop' ? call : null
    this.desk.holdFor(this.call?.state === 'paused' ? this.call.conversationId : null)
    const { call: now } = this
    const isResumed = wasPaused && now !== null && now.state !== 'paused'

    // Звонок продолжился - снимается и пауза капсулы его разговора, поставленная до звонка: в
    // звонке пауза одна. Пауза капсулы чужого чата остаётся его.
    if (isResumed && this.desk.holding === now.conversationId) this.desk.resume()
    this.showCapsule()
  }

  /**
   * Звонок кончился: шёл показ или ИИ держал мышь - его работа на экране кончается с ним
   * (endsScreenWork, ADR 0150), как по Stop в капсуле. Иначе после трубки ИИ кликал бы дальше.
   */
  callEnded(call: VoiceCallView, reason: VoiceCallEnd): void {
    const key = call.conversationId
    const isActing = this.desk.holding === key

    if (!endsScreenWork(call, reason, this.desk.holding)) return

    if (isActing) this.desk.stop()
    this.stopped(key)
  }

  /** Сказать всем слушателям Stop (onStopped). */
  private stopped(key: string): void {
    for (const listener of this.stopListeners) listener(key)
  }

  /** Что рисует окно меток показа Walkthrough (ADR 0134) - его странице, когда она открылась. */
  walkthroughView(): WalkthroughMarksView {
    return this.marks.current()
  }

  /** Что показывает пульт звонка (ADR 0135, 0140) - его странице, когда она открылась. */
  walkthroughPanel(): WalkthroughPanelView {
    return this.panel.current()
  }

  /**
   * Человек нарисовал пометку в окне меток (точки окна): в точки экрана - и показу. Окна меток не
   * видно - рисовать было негде, пометка опоздала.
   */
  walkthroughStroke(pen: WalkthroughPen, points: MarkPoint[]): void {
    const onScreen = this.marks.toScreen(points)

    if (onScreen) this.walkthrough.stroke(pen, onScreen)
  }

  /**
   * Модель разговора сказала фразу: капсула покажет её, пока модель думает до следующего шага.
   * Слова приносит тот, кто знает провайдера (ide-features), - Computer о лентах не знает.
   */
  heard(conversationId: string, saying: string): void {
    this.desk.heard(conversationId, saying)
  }

  /**
   * Модель разговора взялась за следующий шаг (ADR 0253): за Computer - экран ждёт его, за другое
   * дело - человек получает экран сразу. Шаги, как и слова, приносит ide-features.
   */
  stepped(conversationId: string, turn: DeskTurn): void {
    this.desk.stepped(conversationId, turn)
  }

  /**
   * Разговоры панели поменялись: тот, что держит компьютер, встал на вопросе к человеку или
   * получил ответ - капсула говорит, что его ждут (ADR 0159). Разговоры приносит тот, кто знает
   * панели (ide-features).
   */
  conversationsChanged(conversations: readonly Conversation[]): void {
    const key = this.desk.holding
    const held = key === null ? undefined : conversations.find((one) => one.id === key)

    if (key !== null && held) this.desk.asked(key, capsuleAskOf(held, Date.now()))
  }

  /**
   * Вопрос хранилища встал (ADR 0173): задан разговору, который держит компьютер, - он и в
   * капсуле, с кнопками ответа. Отвечать там, а не в окне IDE, - не уводить фокус из приложения,
   * куда ИИ печатает.
   */
  secretAsked(question: SecretQuestion): void {
    const key = this.desk.holding

    if (key === null || question.conversationId !== key) return

    this.secretItem = question.itemId
    this.desk.secretAsked(key, {
      text: question.title,
      remember: question.remember,
      at: Date.now(),
    })
  }

  /** Вопрос хранилища снят (ответ где угодно, отказ, обрыв вызова): капсула его больше не держит. */
  secretSettled(itemId: string): void {
    const key = this.desk.holding

    if (this.secretItem !== itemId) return

    this.secretItem = null
    if (key !== null) this.desk.secretAsked(key, null)
  }

  /**
   * Нажать кнопку карточки вопроса хранилища (id - SECRET_ACTIONS): ответ из капсулы идёт той же
   * дорогой, что из окна. Ставит тот, кто знает уведомления (ide-features).
   */
  answerSecret: (itemId: string, actionId: string) => void = () => undefined

  /**
   * Человек нажал «к чату» в капсуле, пока разговор ждёт его (ADR 0159): IDE выходит вперёд с
   * этим чатом. Ставит тот, кто знает панели и окно (ide-features).
   */
  openChat: (key: string) => void = () => undefined

  /**
   * Чья работа - для капсулы (ADR 0253): разговор звонка и проект по папке знают панели и окно
   * проектов. Ставит тот, кто их знает (computer-chats).
   */
  owners: CapsuleOwners = {
    ofChat: () => null,
    project: (projectPath) => ({ name: basename(projectPath), home: false }),
  }

  /**
   * Кто слушает Stop капсулы и конец звонка: разговор останавливается целиком (computer-chats),
   * чтение календаря по экрану гаснет (calendar-setup). Слушателей несколько, и порядок сборки
   * им не важен: каждый подписывается сам, а не перезаписывает чужого.
   */
  private readonly stopListeners = new Set<(key: string) => void>()

  /**
   * Человек нажал Stop в капсуле или кончился звонок: разговор, который держал компьютер,
   * останавливается целиком, а не только его шаг, - иначе модель, получив отказ, тут же брала бы
   * компьютер снова. Ключ - разговор или процесс без разговора. Ответ - отписка.
   */
  onStopped(listener: (key: string) => void): () => void {
    this.stopListeners.add(listener)

    return () => this.stopListeners.delete(listener)
  }

  /** ИИ попросил экран (ADR 0322): звук вопроса. Ставит тот, кто знает окно (computer-chats). */
  screenAsked: () => void = () => undefined

  /** Чего ждёт вызов (ADR 0322), с каждой переменой капсулы: строке вызова в чате. Ставит computer-chats. */
  onWait: (wait: ComputerWait | null) => void = () => undefined

  /** Пауза и микрофон звонка - кнопки капсулы (ADR 0150). Ставит связка показа (walkthrough-wiring.ts). */
  callButtons: {
    pause: (callId: string, on: boolean) => void
    mute: (callId: string, on: boolean) => void
  } = { pause: () => undefined, mute: () => undefined }

  /**
   * Разговор кончил работу, в которой брал компьютер, а человек его не трогал (ADR 0130): IDE
   * выходит вперёд с этим чатом. Ставит тот, кто знает панели и окно (ide-features).
   */
  finished: (key: string) => void = () => undefined

  /**
   * Кнопка капсулы. В звонке (ADR 0150) пауза - пауза всего звонка, микрофон - его микрофон, Stop
   * нет: звонок кончает трубка. Без звонка - пауза и остановка Computer Use. «К чату» (ADR 0159) -
   * везде одна.
   */
  control(action: CapsuleAction): CapsuleView | null {
    const { call } = this
    const key = this.desk.holding

    // К чату - и в звонке, и без него: ответ на вопрос ждут там.
    if (action === 'chat') {
      if (key) this.openChat(key)
    } else if (action === 'start' || action === 'notNow') {
      this.desk.answerPermit(action === 'start')
    } else if (action === 'allowOnce' || action === 'allowChat' || action === 'deny') {
      const item = this.secretItem
      const button = { allowOnce: 'once', allowChat: 'chat', deny: 'deny' } as const

      if (item) this.answerSecret(item, SECRET_ACTIONS[button[action]])
    } else if (call && this.capsule.view()?.call) {
      if (action === 'pause') this.callButtons.pause(call.id, true)
      else if (action === 'resume') {
        // Пауза капсулы, поставленная до звонка, видна в капсуле звонка и снимается той же кнопкой.
        this.desk.resume()
        this.callButtons.pause(call.id, false)
      } else if (action === 'mute' || action === 'unmute') {
        this.callButtons.mute(call.id, action === 'mute')
      }
    } else if (action === 'pause') this.desk.pause()
    else if (action === 'resume') this.desk.resume()
    else if (action === 'stop') {
      this.desk.stop()
      if (key) this.stopped(key)
    }

    return this.capsule.view()
  }

  /** В звонке идёт показ этого разговора (ADR 0134): человек сам позвал ИИ на экран и смотрит. */
  private isShowing(key: string): boolean {
    return this.call?.screen === 'showing' && this.call.conversationId === key
  }

  /** Коннектор выключили или удалили: всё, что шло, обрывается, капсула и метки гаснут. */
  idle(): void {
    this.desk.dispose()
    this.walkthrough.dispose()
  }

  private showCapsule(): void {
    const { holding, owner } = this.desk
    const desk = { view: this.desk.view(), holding, owner }
    const view = capsuleOf(desk, this.call, this.remote.isUp)

    this.capsule.show(view && { ...view, owner: capsuleOwnerOf(desk, this.call, this.owners) })

    this.onWait(computerWaitOf(this.capsule.view()))
    this.onCapsule?.()
  }

  stop(): void {
    this.desk.dispose()
    this.walkthrough.dispose()
    this.pointer.dispose()
    this.pointerWindow.destroy()
    this.marks.destroy()
    this.panel.destroy()
    this.capsule.destroy()
  }
}
