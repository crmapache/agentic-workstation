import type { Conversation } from '@shared/conversation'
import type { FeedItem, FeedPatch } from '@shared/conversation-feed'
import type {
  VoiceScreen,
  VoiceCallEnd,
  VoiceCallView,
  VoiceKeyCheck,
  VoiceLanguage,
  VoiceSettings,
  VoiceCallState,
} from '@shared/voice'

import type { DeepgramDial } from '../deepgram/deepgram-link'
import type { ListenTrouble } from '../deepgram/flux-listen'
import { DUCK_LEVEL } from './barge-in'
import { CallWatch, CallAlarms } from './call-alarms'
import type { AgentWork, CallAgent } from './call-brain'
import { CallBrain } from './call-brain'
import type { BargeIn } from './call-ears'
import { CallEars } from './call-ears'
import { CallFloor } from './call-floor'
import { earsLine, mouthLine } from './call-line'
import { CallMouth } from './call-mouth'
import { CallPause } from './call-pause'
import { CallShow, type ShowHooks } from './call-show'
import type { SpokenAnswer } from './mouth-answer'
import type { Timer } from './utterances'
import type { VoiceEndpoint } from './voice-endpoint'
import { phrasesOf } from './voice-phrases'

/** Связь с телефоном потеряна - сессия ждёт его столько (spec: 60 с). */
export const LINE_LOST_MS = 60_000

export type VoiceCallOptions = {
  id: string
  conversationId: string
  /** screen - может ли звонок показывать на экране: 'ready' или null (ADR 0140). */
  view: Pick<VoiceCallView, 'provider' | 'origin' | 'startedAt' | 'screen'>
  settings: VoiceSettings
  key: string
  dial: DeepgramDial
  timer: Timer
  now: () => number
  endpoint: VoiceEndpoint
  agent: CallAgent
  checkKey: () => Promise<VoiceKeyCheck>
  onView: (view: VoiceCallView) => void
  onEnded: (reason: VoiceCallEnd) => void
  /** Ответ прозвучал целиком: его звук - в запас «Прочитать вслух» (ADR 0106). */
  onSpoken?: ((spoken: SpokenAnswer) => void) | undefined
  /** Звонок с экраном: что показ забирает у реплик человека (ADR 0134, 0135, 0140). */
  show?: ShowHooks | undefined
}

/**
 * Звонок (ADR 0104): уши (Flux STT), рот (Flux TTS) и мозг (разговор панели) вокруг одной
 * конечной точки. Состояние звонка выводится из них: пауза, переподключение, говорю,
 * выполняю, думаю, слушаю. Пауза (кнопка звонка, телефон заблокирован, ADR 0150) - звонок не
 * слышит и молчит сразу, Deepgram закрыт и минуты не идут; разговор не трогается, что агент
 * скажет за паузу, ждёт во рту. Продолжение открывает Deepgram заново, рот договаривает с
 * оборванного предложения. Человек заговорил - слово у него (ADR 0187, CallFloor).
 */
export class VoiceCall {
  private ears: CallEars
  private readonly mouth: CallMouth
  private readonly brain: CallBrain
  /** Слово человека: рот ждёт его реплики, она решает, договорить или остановить агента. */
  private readonly floor: CallFloor
  private work: AgentWork = { state: 'idle', tool: null }
  private heard = ''
  private muted = false
  private troubled = false
  private ended = false
  /** В звонке уже был показ (ADR 0151): после него тишина кладёт трубку. */
  private showed = false
  /** Настройки звонка: скорость и перебивание меняются на лету, остальное - с ним же до конца. */
  private settings: VoiceSettings
  private readonly alarms: CallAlarms
  /** Сторожа тишины и тихого сигнала на будильниках звонка. */
  private readonly watch: CallWatch
  /** Пауза звонка и кто ждёт продолжения: показ и действия на экране стоят (ADR 0150). */
  private readonly pausing = new CallPause()
  /**
   * Голос показа Walkthrough (ADR 0135): фразы инструментов своим ходом голоса, отклик на реплику,
   * ожидание ответа человека. Им пользуется показ (walkthrough-call.ts).
   */
  readonly show: CallShow

  constructor(private readonly options: VoiceCallOptions) {
    this.settings = options.settings
    this.alarms = new CallAlarms(options.timer)
    this.watch = new CallWatch({
      alarms: this.alarms,
      isIdle: () => this.work.state === 'idle' && !this.pausing.isOn,
      needsTone: () =>
        this.settings.stillHere && (this.state === 'working' || this.state === 'thinking'),
      askStillThere: () => {
        const language = this.replyLanguage

        this.mouth.say(`still-there:${Date.now()}`, phrasesOf(language).stillThere, language, true)
      },
      hangUp: () => this.end('silence'),
      tone: () => this.options.endpoint.cue({ kind: 'tone' }),
      isQuietAfterShow: () => this.isQuietAfterShow,
      showDone: () => this.end('showDone'),
    })
    this.mouth = this.newMouth()
    this.ears = this.newEars(null, [])
    this.brain = new CallBrain({
      agent: options.agent,
      mouth: () => this.mouth,
      language: () => this.replyLanguage,
      onWork: (work) => {
        this.work = work
        this.changed()
      },
      screen: () => this.screen,
      drawn: options.show?.drawn,
      now: options.now,
    })
    this.floor = new CallFloor({
      mouth: () => this.mouth,
      brain: this.brain,
      isShowing: () => this.show.isShowing,
      alarms: this.alarms,
      show: (utterance) => {
        if (this.show.isShowing) this.show.acknowledge(utterance.language)

        return this.options.show?.intercept(utterance) ?? false
      },
    })
    this.show = new CallShow({
      mouth: () => this.mouth,
      language: () => this.replyLanguage,
      isEnded: () => this.ended,
      isPaused: () => this.pausing.isOn,
      hearing: () => this.heard !== '',
      onChange: () => this.changed(),
      toolStarted: (limitMs) => this.brain.toolStarted(limitMs, options.timer),
    })
  }

  get view(): VoiceCallView {
    const { id, conversationId, view } = this.options

    return {
      id,
      conversationId,
      ...view,
      screen: this.screen,
      state: this.state,
      tool: this.work.tool,
      heard: this.heard,
      muted: this.muted,
      language: this.ears.lastLanguage,
      agentBusy: this.work.state !== 'idle',
    }
  }

  get conversationId(): string {
    return this.options.conversationId
  }

  /** Звонок не на паузе: сразу, с продолжения или с концом звонка (ADR 0150). */
  live(): Promise<void> {
    return this.ended ? Promise.resolve() : this.pausing.passed()
  }

  /**
   * Экран в звонке (ADR 0140): может показывать (ready), показ идёт (showing); звонок только
   * голосом - null.
   */
  get screen(): VoiceScreen | null {
    if (this.options.view.screen === null) return null

    return this.show.isShowing ? 'showing' : 'ready'
  }

  /**
   * Начать: звонок слушает молча - о подключении человеку говорит сигнал конечной точки, а показ
   * на экране начнёт модель, когда он попросит.
   */
  start(items: readonly FeedItem[]): void {
    this.options.agent.notice('voice-started', this.options.view.origin)
    this.brain.seed(items)
    this.ears.start()
    this.mouth.warm(this.replyLanguage)
    this.watch.silence()
    this.changed()
  }

  mic(pcm: Uint8Array): void {
    if (!this.pausing.isOn && !this.ended) this.ears.mic(pcm)
  }

  played(epoch: number, ms: number): void {
    this.mouth.played(epoch, ms)
  }

  feed(patch: FeedPatch): void {
    if (patch.conversationId === this.conversationId) this.brain.feed(patch)
  }

  conversation(conversation: Conversation | null): void {
    if (!conversation) this.end('conversationGone')
    else this.brain.state(conversation)
  }

  /** Настройки поменяли посреди звонка: скорость речи и перебивание - сразу. */
  applySettings(settings: VoiceSettings): void {
    this.settings = {
      ...this.settings,
      speed: settings.speed,
      bargeIn: settings.bargeIn,
      stillHere: settings.stillHere,
    }
    this.mouth.setSpeed(settings.speed)
    this.ears.setBargeIn(settings.bargeIn)
  }

  /**
   * Кнопка «Стоп»: замолчать (и ответ, у которого звука ещё нет) и остановить работу агента.
   * Новая эпоха - всегда: конечная точка могла ещё играть то, что рот уже считает прозвучавшим.
   */
  stop(): void {
    this.mouth.cut(true)
    if (this.work.state !== 'idle') this.brain.interrupt()
  }

  mute(on: boolean): void {
    this.muted = on
    this.changed()
  }

  pause(): void {
    if (this.ended || !this.pausing.start()) return

    // Сказанное до паузы уходит, недоговорённое - нет: человек прервал себя кнопкой. Его слово
    // без реплики не держит рот: после паузы агент договорит.
    this.ears.flush()
    this.floor.passed()
    this.heard = ''
    // Deepgram закрыт, пока звонок на паузе; что агент скажет за это время, ждёт во рту.
    this.mouth.pause()
    this.ears.stop()
    this.troubled = false
    this.watch.rest()
    this.changed()
  }

  resume(): void {
    if (this.ended || !this.pausing.stop()) return

    // Языки звонка переживают паузу: новые уши начинают с них, а не с первой новой реплики.
    this.ears = this.newEars(this.ears.lastLanguage, this.ears.learned)
    this.ears.start()
    this.mouth.resume()
    this.mouth.warm(this.replyLanguage)
    this.watch.silence()
    this.changed()
  }

  /** Связь с конечной точкой пропала: ждать её 60 с, потом положить трубку. */
  lineLost(): void {
    this.alarms.arm('line', () => this.end('lostLine'), LINE_LOST_MS)
  }

  lineBack(): void {
    this.alarms.disarm('line')
  }

  end(reason: VoiceCallEnd): void {
    if (this.ended) return

    this.ended = true

    // Разговор закрыли - ждавшие реплики идти некуда. Иначе - уходят в его очередь.
    const keep = reason !== 'conversationGone'

    try {
      if (keep) this.ears.flush()
      if (keep) this.brain.flush()
      if (keep) this.options.agent.notice('voice-ended', reason)
    } catch (error) {
      console.warn('Voice: the call could not leave its last words', error)
    } finally {
      this.ears.stop()
      this.mouth.stop()

      this.alarms.clear()
      this.pausing.release()
      this.options.endpoint.cue({ kind: 'ended', reason, conversationId: this.conversationId })
      this.options.onEnded(reason)
    }
  }

  /**
   * Показ уже кончился, и всё тихо (ADR 0151): агент свободен, реплика человека не ждёт его
   * ответа, звонок слушает (договорил, не пауза, не переподключение), человек молчит и микрофон
   * включён. Тогда через AFTER_SHOW_MS звонок кладёт трубку сам.
   */
  private get isQuietAfterShow(): boolean {
    const isIdle = this.work.state === 'idle' && !this.brain.owesReply

    return (
      this.showed &&
      !this.show.isShowing &&
      isIdle &&
      this.state === 'listening' &&
      !this.heard &&
      !this.muted
    )
  }

  private get replyLanguage(): VoiceLanguage {
    return this.ears.lastLanguage ?? this.settings.expected[0] ?? 'en'
  }

  private get state(): VoiceCallState {
    if (this.pausing.isOn) return 'paused'
    if (this.troubled) return 'reconnecting'
    if (this.mouth.isSpeaking) return 'speaking'
    // Показ ждёт человека: агент работает инструментом, а звонок слушает.
    if (this.work.state !== 'idle' && !this.show.listening) return this.work.state

    return 'listening'
  }

  private newMouth(): CallMouth {
    return new CallMouth({
      ...mouthLine(this.options, this.settings),
      onSpeaking: () => this.changed(),
      onCut: (_, spoken) => this.brain.cut(spoken),
      onReply: () => this.brain.replied(),
      onSpoken: this.options.onSpoken,
    })
  }

  private newEars(language: VoiceLanguage | null, also: readonly VoiceLanguage[]): CallEars {
    return new CallEars({
      ...earsLine(this.options, this.settings),
      isSpeaking: () => this.mouth.isSpeaking,
      recentlySaid: () => this.mouth.recentlySaid,
      isAgentBusy: () => !this.show.listening && this.brain.isBusy,
      onHeard: (text) => {
        this.heard = text
        if (text) this.watch.silence()
        if (text) this.floor.hearing()
        this.changed()
      },
      language,
      also,
      onAside: (text) => {
        this.floor.passed()
        this.options.agent.notice('voice-aside', text)
      },
      onDropped: () => this.floor.passed(),
      onUtterance: (utterance) => this.floor.said(utterance),
      onBargeIn: (action) => this.bargeIn(action),
      onStopWord: () => this.brain.halt(),
      onTrouble: (trouble) => void this.trouble(trouble),
    })
  }

  /**
   * Человек заговорил поверх ответа: точно к ИИ (stop) - оборвать и отдать ему слово; похоже, он
   * (hold) - слово ему, рот держит недосказанное до его реплики (ADR 0187); ещё неясно - приглушить.
   */
  private bargeIn(action: BargeIn): void {
    if (action === 'stop') this.mouth.cut()
    if (action === 'stop' || action === 'hold') this.floor.take(action === 'stop')
    else this.options.endpoint.cue({ kind: 'duck', level: action === 'duck' ? DUCK_LEVEL : 1 })
  }

  private async trouble(trouble: ListenTrouble): Promise<void> {
    if (trouble !== 'failed') {
      this.troubled = trouble === 'reconnecting'
      this.changed()

      return
    }

    const check = await this.options.checkKey()

    this.end(check === 'invalid' ? 'keyRejected' : 'deepgram')
  }

  private changed(): void {
    if (this.ended) return

    if (this.show.isShowing) this.showed = true

    this.watch.work()
    this.watch.afterShow()
    this.options.endpoint.cue({ kind: 'state', call: this.view })
    this.options.onView(this.view)
  }
}
