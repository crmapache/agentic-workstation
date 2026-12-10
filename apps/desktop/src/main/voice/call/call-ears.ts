import type { VoiceRegion, VoiceBargeIn, VoiceLanguage, VoiceLanguageMode } from '@shared/voice'

import type { DeepgramDial } from '../deepgram/deepgram-link'
import type { ListenTrouble } from '../deepgram/flux-listen'
import { FluxListen } from '../deepgram/flux-listen'
import type { FluxTurn } from '../deepgram/flux-turn'
import { judgeBargeIn, BARGE_IN_WINDOW_MS } from './barge-in'
import { isForeignSpeech } from './call-language'
import type { Timer, Utterance } from './utterances'
import { UtteranceDesk } from './utterances'
import { hasStopWord } from './voice-words'

/** Что делать с ответом, пока человек, кажется, заговорил поверх. */
export type BargeIn = 'duck' | 'unduck' | 'stop'

export type CallEarsOptions = {
  key: string
  region: VoiceRegion
  mode: VoiceLanguageMode
  hints: readonly VoiceLanguage[]
  bargeIn: VoiceBargeIn
  dial: DeepgramDial
  timer: Timer
  now: () => number
  /** Говорит ли сейчас агент (рот звонка) и что из сказанного может звучать из колонок. */
  isSpeaking: () => boolean
  recentlySaid: () => string
  /** Говорит или работает ли агент: поддакивание тогда не реплика. */
  isAgentBusy: () => boolean
  onHeard: (text: string) => void
  onUtterance: (utterance: Utterance) => void
  /** Реплика не на языке звонка или неразборчивая (ADR 0138). */
  onAside: (text: string) => void
  /** Язык звонка, который уже есть (возобновление после паузы). */
  language: VoiceLanguage | null
  /** Другие языки человека в звонке, которые уже есть (ADR 0151). */
  also?: readonly VoiceLanguage[] | undefined
  onBargeIn: (action: BargeIn) => void
  /** В ходе прозвучало слово остановки: агент замолкает и останавливается, не дожидаясь паузы. */
  onStopWord: () => void
  onTrouble: (trouble: ListenTrouble) => void
}

/**
 * Уши звонка: микрофон - в Flux STT, ходы - в реплики чата. Пока агент говорит, ход сначала
 * проверяется на перебивание (spec, «Перебивание», два шага): начало реплики приглушает ответ,
 * подтверждённые слова обрывают его, окно без слов возвращает громкость. Реплика поверх ответа,
 * которая его не оборвала (эхо, «угу»), в чат не идёт. Слово остановки действует сразу, а реплика
 * с ним, как любая, уходит после паузы.
 */
export class CallEars {
  private readonly listen: FluxListen
  private readonly desk: UtteranceDesk
  private closeWindow: (() => void) | null = null
  private ducked = false
  /** В этом ходе «стоп» уже сработал: дальше ход только дописывает слова. */
  private stopHeard = false
  private bargeIn: VoiceBargeIn

  constructor(private readonly options: CallEarsOptions) {
    this.bargeIn = options.bargeIn
    const { key, region, mode, hints, dial, timer } = options

    this.desk = new UtteranceDesk({
      mode,
      timer,
      now: options.now,
      onHeard: options.onHeard,
      language: options.language,
      also: options.also,
      onUtterance: options.onUtterance,
      onAside: options.onAside,
      isAgentBusy: options.isAgentBusy,
    })
    this.listen = new FluxListen({
      key,
      region,
      mode,
      hints,
      dial,
      timer,
      onTurn: (turn) => this.turn(turn),
      onTrouble: options.onTrouble,
    })
  }

  get lastLanguage(): VoiceLanguage | null {
    return this.desk.lastLanguage
  }

  /** Другие языки, на которых человек обращался к ИИ: новые уши после паузы начнут с них. */
  get learned(): readonly VoiceLanguage[] {
    return this.desk.learned
  }

  start(): void {
    this.listen.start()
  }

  /** Насколько легко перебить - на лету, со следующей реплики. */
  setBargeIn(level: VoiceBargeIn): void {
    this.bargeIn = level
  }

  mic(pcm: Uint8Array): void {
    this.listen.send(pcm)
  }

  /** Звонок кончается: то, что ждало склейки, уходит. */
  flush(): void {
    this.desk.flush()
  }

  stop(): void {
    this.endWindow()
    this.listen.stop()
  }

  private turn(turn: FluxTurn): void {
    this.noteStop(turn)

    if (!this.options.isSpeaking()) {
      this.endWindow()
      this.desk.turn(turn)

      return
    }

    // Чужая речь (приложение озвучивает ходы, человек говорит не с ИИ) ответ не обрывает (ADR
    // 0138); чужая - не на одном из языков человека в звонке (ADR 0151).
    const verdict = isForeignSpeech(turn.transcript, turn.languages, this.desk.languages)
      ? 'wait'
      : judgeBargeIn(this.bargeIn, turn, this.options.recentlySaid())

    if (verdict === 'stop') {
      this.endWindow()
      this.options.onBargeIn('stop')
      // Агент замолчал - реплика идёт обычным путём: живой текст и чат. Перебил - значит, это
      // человек: реплика уйдёт агенту и не на языке звонка (ADR 0151).
      this.desk.cutsIn()
      this.desk.turn(turn)

      return
    }

    if (turn.event === 'EndOfTurn') {
      // Эхо или поддакивание поверх ответа - не реплика.
      this.endWindow()
      this.desk.skip()

      return
    }

    if (verdict === 'wait' && turn.event === 'StartOfTurn' && !this.closeWindow) {
      this.ducked = true
      this.options.onBargeIn('duck')
      this.closeWindow = this.options.timer(() => {
        this.closeWindow = null
        this.unduck()
      }, BARGE_IN_WINDOW_MS)
    }
  }

  /** Слово остановки - раз за ход, на первом же его появлении, хоть ход ещё идёт. */
  private noteStop(turn: FluxTurn): void {
    if (!this.stopHeard && hasStopWord(turn.transcript)) {
      this.stopHeard = true
      this.options.onStopWord()
    }

    if (turn.event === 'EndOfTurn') this.stopHeard = false
  }

  private endWindow(): void {
    this.closeWindow?.()
    this.closeWindow = null
    this.unduck()
  }

  private unduck(): void {
    if (!this.ducked) return

    this.ducked = false
    this.options.onBargeIn('unduck')
  }
}
