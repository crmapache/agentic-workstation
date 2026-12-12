import type { VoiceRegion, VoiceBargeIn, VoiceLanguage, VoiceLanguageMode } from '@shared/voice'

import type { DeepgramDial } from '../deepgram/deepgram-link'
import type { ListenTrouble } from '../deepgram/flux-listen'
import { FluxListen } from '../deepgram/flux-listen'
import type { FluxTurn } from '../deepgram/flux-turn'
import { judgeBargeIn, BARGE_IN_WINDOW_MS } from './barge-in'
import { isForeignSpeech } from './call-language'
import type { SaidNow } from './mouth-echo'
import type { Timer, Utterance } from './utterances'
import { UtteranceDesk } from './utterances'
import { isEcho, wordsOf, hasStopWord, isBackchannel } from './voice-words'

/**
 * Что делать с ответом, пока человек, кажется, заговорил: приглушить и вернуть громкость, держать
 * до его реплики (hold, ADR 0187) или оборвать - он точно обращается к ИИ (stop).
 */
export type BargeIn = 'duck' | 'unduck' | 'hold' | 'stop'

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
  recentlySaid: () => SaidNow
  /** Говорит или работает ли агент: поддакивание тогда не реплика. */
  isAgentBusy: () => boolean
  onHeard: (text: string) => void
  onUtterance: (utterance: Utterance) => void
  /** Реплика не на языке звонка или неразборчивая (ADR 0138). */
  onAside: (text: string) => void
  /** Человек сказал что-то, что репликой не стало: шум, поддакивание, пустой ход (ADR 0187). */
  onDropped: () => void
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
 * подтверждённые слова его держат (ADR 0187), окно без слов возвращает громкость. Реплика поверх
 * ответа, которая его не остановила (эхо, «угу»), в чат не идёт. Человек заговорил, пока агент
 * молчит, - то, что агент скажет за это время, тоже ждёт его реплики. Слово остановки действует
 * сразу, а реплика с ним, как любая, уходит, когда человек договорил.
 */
export class CallEars {
  private readonly listen: FluxListen
  private readonly desk: UtteranceDesk
  private closeWindow: (() => void) | null = null
  private ducked = false
  /** В этом ходе «стоп» уже сработал: дальше ход только дописывает слова. */
  private stopHeard = false
  /** Ход Flux, который начался эхом ответа, пока агент говорил (ADR 0187): его хвост - не человек. */
  private echoTurn: number | null = null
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
      onDropped: options.onDropped,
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

    const isForeign = isForeignSpeech(turn.transcript, turn.languages, this.desk.languages)

    if (!this.options.isSpeaking()) {
      this.endWindow()

      if (this.isEchoTail(turn)) {
        if (turn.event === 'EndOfTurn') this.desk.skip()

        return
      }

      // Слово у человека (ADR 0187): что агент начнёт говорить, пока он говорит, ждёт его реплики.
      // Чужая речь рядом слова не берёт - агент не молчит из-за телевизора.
      if (!isForeign && wordsOf(turn.transcript).length > 0) this.options.onBargeIn('hold')
      this.desk.turn(turn)

      return
    }

    // Чужая речь (приложение озвучивает ходы, человек говорит не с ИИ) ответ не обрывает (ADR
    // 0138); чужая - не на одном из языков человека в звонке (ADR 0151).
    const verdict = isForeign
      ? 'wait'
      : judgeBargeIn(this.bargeIn, turn, this.options.recentlySaid())

    this.echoTurn = verdict === 'wait' ? turn.turnIndex : null

    if (verdict === 'stop' || verdict === 'hold') {
      this.endWindow()
      this.options.onBargeIn(verdict)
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

  /**
   * Хвост хода Flux, который начался эхом, пока агент говорил, а кончается уже в тишине (ADR 0187):
   * пока в нём только эхо прозвучавшего, это не человек. Новый ход и слова человека в хвосте - уже
   * он; «угу» и «да» решает реплика, как всегда.
   */
  private isEchoTail(turn: FluxTurn): boolean {
    if (turn.event === 'StartOfTurn') this.echoTurn = null
    if (turn.turnIndex !== this.echoTurn || isBackchannel(turn.transcript)) return false

    const said = this.options.recentlySaid()
    const words = wordsOf(turn.transcript).length

    if (words > 0 && isEcho(turn.transcript, words <= 2 ? said.near : said.all)) return true

    this.echoTurn = null

    return false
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
