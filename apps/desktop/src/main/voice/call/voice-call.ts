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
import { CallAlarms } from './call-alarms'
import type { AgentWork, CallAgent } from './call-brain'
import { CallBrain } from './call-brain'
import type { BargeIn } from './call-ears'
import { CallEars } from './call-ears'
import type { SpokenAnswer } from './call-mouth'
import { CallMouth } from './call-mouth'
import { CallShow, type ShowHooks } from './call-show'
import type { Timer } from './utterances'
import type { VoiceEndpoint } from './voice-endpoint'
import { phrasesOf } from './voice-phrases'
import { isStopOnly } from './voice-words'

/** После стольких минут тишины звонок спрашивает «ты ещё тут?» (spec, «Долго никто не говорит»). */
export const SILENCE_MS = 10 * 60_000
/** Столько ждать ответа на «ты ещё тут?», потом положить трубку. */
const GOODBYE_MS = 60_000
/** Агент работает молча дольше этого - тихий сигнал «я ещё тут», и так же дальше. */
const STILL_HERE_MS = 15_000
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
 * выполняю, думаю, слушаю. Пауза (телефон заблокирован) закрывает Deepgram - минуты не идут,
 * разговор не трогается; возобновление открывает его заново.
 */
export class VoiceCall {
  private ears: CallEars
  private mouth: CallMouth
  private readonly brain: CallBrain
  private work: AgentWork = { state: 'idle', tool: null }
  private heard = ''
  private muted = false
  private paused = false
  private troubled = false
  private ended = false
  /** Настройки звонка: скорость и перебивание меняются на лету, остальное - с ним же до конца. */
  private settings: VoiceSettings
  private readonly alarms: CallAlarms
  /**
   * Голос показа Walkthrough (ADR 0135): фразы инструментов своим ходом голоса, отклик на реплику,
   * ожидание ответа человека. Им пользуется показ (ide-features).
   */
  readonly show: CallShow

  constructor(private readonly options: VoiceCallOptions) {
    this.settings = options.settings
    this.alarms = new CallAlarms(options.timer)
    this.mouth = this.newMouth()
    this.ears = this.newEars(null)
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
    })
    this.show = new CallShow({
      mouth: () => this.mouth,
      language: () => this.replyLanguage,
      isLive: () => !this.paused && !this.ended,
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
    this.watchSilence()
    this.changed()
  }

  mic(pcm: Uint8Array): void {
    if (!this.paused && !this.ended) this.ears.mic(pcm)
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
    if (this.paused || this.ended) return

    this.paused = true
    // Deepgram закрыт, пока звонок на паузе; что агент скажет за это время, мозг копит.
    this.brain.hold()
    this.mouth.stop()
    this.ears.stop()
    this.troubled = false
    this.changed()
  }

  resume(): void {
    if (!this.paused || this.ended) return

    this.paused = false
    // Новый рот - с новой эпохи: проигрыватель конечной точки мог уйти вперёд после перебивания,
    // и кадры прежней эпохи он бы выкинул.
    const epoch = this.mouth.currentEpoch + 1

    this.mouth = this.newMouth(epoch)
    this.options.endpoint.cue({ kind: 'stopPlayback', epoch })
    // Язык звонка переживает паузу: новые уши начинают с него, а не с первой новой реплики.
    this.ears = this.newEars(this.ears.lastLanguage)
    this.ears.start()
    this.mouth.warm(this.replyLanguage)
    this.brain.release()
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
      this.options.endpoint.cue({ kind: 'ended', reason, conversationId: this.conversationId })
      this.options.onEnded(reason)
    }
  }

  private get replyLanguage(): VoiceLanguage {
    return this.ears.lastLanguage ?? this.settings.expected[0] ?? 'en'
  }

  private get state(): VoiceCallState {
    if (this.paused) return 'paused'
    if (this.troubled) return 'reconnecting'
    if (this.mouth.isSpeaking) return 'speaking'
    // Показ ждёт человека: агент работает инструментом, а звонок слушает.
    if (this.work.state !== 'idle' && !this.show.listening) return this.work.state

    return 'listening'
  }

  private newMouth(epoch = 0): CallMouth {
    const { key, dial, timer, endpoint } = this.options
    const { settings } = this

    return new CallMouth({
      epoch,
      key,
      region: settings.region,
      speed: settings.speed,
      voices: settings.voices,
      dial,
      timer,
      endpoint,
      onSpeaking: () => this.changed(),
      onCut: (_, spoken) => this.brain.cut(spoken),
      onSpoken: this.options.onSpoken,
    })
  }

  private newEars(language: VoiceLanguage | null): CallEars {
    const { key, dial, timer, now } = this.options
    const { settings } = this

    return new CallEars({
      key,
      region: settings.region,
      mode: settings.languageMode,
      hints: settings.expected,
      bargeIn: settings.bargeIn,
      dial,
      timer,
      now,
      isSpeaking: () => this.mouth.isSpeaking,
      recentlySaid: () => this.mouth.recentlySaid,
      isAgentBusy: () => !this.show.listening && this.brain.isBusy,
      onHeard: (text) => {
        this.heard = text
        if (text) this.watchSilence()
        this.changed()
      },
      language,
      onAside: (text) => this.options.agent.notice('voice-aside', text),
      onUtterance: (utterance) => {
        // «Стоп» и сейчас останавливает работу; остальное может быть ответом ожидания показа.
        if (isStopOnly(utterance.text)) return this.brain.utterance(utterance)
        if (this.show.isShowing) this.show.acknowledge(utterance.language)
        if (this.options.show?.intercept(utterance)) return
        this.brain.utterance(utterance)
      },
      onBargeIn: (action) => this.bargeIn(action),
      onStopWord: () => this.brain.halt(),
      onTrouble: (trouble) => void this.trouble(trouble),
    })
  }

  private bargeIn(action: BargeIn): void {
    if (action === 'stop') this.mouth.cut()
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

  /** Тишина: агент свободен и человек молчит 10 минут - спросить, потом положить трубку. */
  private watchSilence(): void {
    this.alarms.disarm('goodbye')
    this.alarms.arm(
      'silence',
      () => {
        if (this.work.state !== 'idle' || this.paused) return this.watchSilence()

        const language = this.replyLanguage

        this.mouth.say(`still-there:${Date.now()}`, phrasesOf(language).stillThere, language)
        this.alarms.arm('goodbye', () => this.end('silence'), GOODBYE_MS)
      },
      SILENCE_MS,
    )
  }

  /** Тихий сигнал, пока агент работает молча; заговорил или освободился - сигнал не нужен. */
  private watchWork(): void {
    const silentWork = this.state === 'working' || this.state === 'thinking'

    if (!silentWork || !this.settings.stillHere) {
      this.alarms.disarm('tone')

      return
    }

    if (this.alarms.has('tone')) return

    this.alarms.arm(
      'tone',
      () => {
        this.options.endpoint.cue({ kind: 'tone' })
        this.watchWork()
      },
      STILL_HERE_MS,
    )
  }

  private changed(): void {
    if (this.ended) return

    this.watchWork()
    this.options.endpoint.cue({ kind: 'state', call: this.view })
    this.options.onView(this.view)
  }
}
