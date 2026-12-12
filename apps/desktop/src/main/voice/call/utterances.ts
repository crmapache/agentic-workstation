import { readLanguage } from '@shared/text-language'
import type { VoiceLanguage, VoiceLanguageMode } from '@shared/voice'
import { isVoiceLanguage } from '@shared/voice'

import type { FluxTurn, FluxWord } from '../deepgram/flux-turn'
import { confidenceOf } from '../deepgram/flux-turn'
import { isForeign, askedLanguage } from './call-language'
import { wordsOf, isStopOnly, isAddressed, isBackchannel } from './voice-words'

/** Реплика человека, готовая уйти в чат. */
export type Utterance = { text: string; language: VoiceLanguage }

/** Меньше стольких слов язык берётся из прошлой реплики: «ок» не переключает разговор. */
const LANGUAGE_MIN_WORDS = 3
/**
 * Столько тишины после последнего слова реплика ждёт продолжения, когда Flux уже закрыл ход
 * (ADR 0187). Конец реплики решает Flux по смыслу (порог `EOT_THRESHOLD`), а не пауза: три секунды
 * на каждую реплику (владелец, 2026-11-22) делали разговор неживым. Заговорил за это время -
 * следующий ход приклеивается к этому; позже, но до ответа агента, - звонок останавливает агента и
 * досылает продолжение той же мыслью (CallFloor).
 */
export const PAUSE_MS = 800
/** Одно-два слова с уверенностью ниже этой - скорее шум, в чат не идут (spec). */
const NOISE_CONFIDENCE = 0.5
/**
 * Реплика любой длины со средней уверенностью ниже этой - неразборчиво (ADR 0138): агенту не
 * уходит, а ложится в ленту отметкой. Иначе модель переспрашивала «повтори», а работа стояла.
 */
const UNCLEAR_CONFIDENCE = 0.6

/**
 * Язык реплики (spec, «Как выбирается язык»): выбранный - всегда он; в мультирежиме - по словам
 * реплики, а ярлык Flux решает, только когда слова не решают сами (латиница, похожие языки). У
 * короткой реплики - язык прошлой. Ярлыку Flux одному не верим: русскую реплику «Ok, a теперь
 * посмотри…» он назвал pt (звонок 2026-11-21), и пометка велела агенту ответить по-португальски.
 */
export const pickLanguage = (
  mode: VoiceLanguageMode,
  languages: readonly string[],
  text: string,
  previous: VoiceLanguage | null,
): VoiceLanguage => {
  if (mode !== 'multi') return mode
  if (wordsOf(text).length < LANGUAGE_MIN_WORDS && previous) return previous

  const read = readLanguage(text)

  if (read.sure && read.language) return read.language

  return languages.find(isVoiceLanguage) ?? read.language ?? previous ?? 'en'
}

export type Timer = (run: () => void, ms: number) => () => void

/**
 * Реплика, ждущая паузы. addressed - обращена к ИИ: начата словом остановки или обращения или
 * перебила его ответ (ADR 0151) - это человек, на каком бы языке он ни говорил.
 */
type Held = { text: string; words: FluxWord[]; languages: string[]; addressed: boolean }

export type UtteranceDeskOptions = {
  mode: VoiceLanguageMode
  /** Язык звонка, если он уже есть (звонок возобновился после паузы); нет - его даст первая реплика. */
  language?: VoiceLanguage | null | undefined
  /** Другие языки, на которых человек уже обращался к ИИ в этом звонке (ADR 0151). */
  also?: readonly VoiceLanguage[] | undefined
  timer: Timer
  now: () => number
  /** Живой текст реплики, пока человек говорит; пусто - замолчал. */
  onHeard: (text: string) => void
  onUtterance: (utterance: Utterance) => void
  /** Реплика на другом языке или неразборчивая: агенту не идёт, в ленте - отметкой (ADR 0138). */
  onAside: (text: string) => void
  /** Ход или реплика кончились ничем: пустой ход, шум, поддакивание (ADR 0187). */
  onDropped: () => void
  /** Говорит или работает ли агент: поддакивание тогда не реплика. */
  isAgentBusy: () => boolean
}

const join = (...parts: string[]) => parts.filter(Boolean).join(' ')

/**
 * Ходы Flux в реплики чата: живой текст, пока человек говорит, склейка ходов до паузы после
 * последнего слова, отсев шума и поддакивания, язык звонка: его задаёт первая реплика, а меняет
 * только явная просьба (ADR 0138). Реплика на другом языке уходит агенту, только если это язык
 * человека в звонке: на нём он уже обращался к ИИ (ADR 0151); отвечает ИИ на языке звонка.
 */
export class UtteranceDesk {
  private held: Held | null = null
  private dropHold: (() => void) | null = null
  private language: VoiceLanguage | null = null
  /** Языки, на которых человек обращался к ИИ, кроме языка звонка. */
  private readonly also: VoiceLanguage[]
  /** Этот ход Flux перебил ответ агента - его сказал человек. */
  private cutIn = false
  /** Слова текущего хода Flux и когда среди них появилось последнее новое. */
  private turnWords = ''
  private heardAt = 0

  constructor(private readonly options: UtteranceDeskOptions) {
    this.language = options.language ?? (options.mode === 'multi' ? null : options.mode)
    this.also = [...(options.also ?? [])]
  }

  /** Язык звонка: последней реплики, ушедшей в чат. */
  get lastLanguage(): VoiceLanguage | null {
    return this.language
  }

  /** Языки человека в звонке: язык звонка и те, на которых он обращался к ИИ; пока нет - пусто. */
  get languages(): readonly VoiceLanguage[] {
    const call = this.language

    return call ? [call, ...this.also.filter((language) => language !== call)] : []
  }

  /** Языки, на которых человек обращался к ИИ, кроме языка звонка: переживают паузу. */
  get learned(): readonly VoiceLanguage[] {
    return this.also
  }

  /** Идущий ход перебил ответ агента: это человек, его реплика - агенту на любом языке. */
  cutsIn(): void {
    this.cutIn = true
  }

  turn(turn: FluxTurn): void {
    this.noteWords(turn.transcript)

    if (turn.event !== 'EndOfTurn') {
      // Человек продолжил - то, что ждёт, приклеится к этому ходу, а не уйдёт по таймеру.
      if (this.turnWords) this.cancelRelease()
      this.options.onHeard(join(this.held?.text ?? '', turn.transcript))

      return
    }

    this.turnWords = ''

    const held: Held = {
      text: join(this.held?.text ?? '', turn.transcript.trim()),
      words: [...(this.held?.words ?? []), ...turn.words],
      languages: turn.languages.length > 0 ? turn.languages : (this.held?.languages ?? []),
      addressed: (this.held?.addressed ?? false) || this.cutIn || isAddressed(turn.transcript),
    }

    this.cutIn = false

    this.held = held

    if (wordsOf(held.text).length === 0) {
      this.held = null
      this.options.onHeard('')
      this.options.onDropped()

      return
    }

    // «Стоп» и «подожди» сами по себе паузы не ждут: остановка не ждёт ничего.
    if (isStopOnly(held.text)) {
      this.cancelRelease()
      this.release()

      return
    }

    this.options.onHeard(held.text)
    this.waitForPause()
  }

  /**
   * Ход поверх ответа агента или хвост его эха отброшен (эхо, поддакивание) - его слова не
   * реплика. То, что человек сказал до него, по-прежнему уходит после паузы.
   */
  skip(): void {
    this.turnWords = ''
    this.cutIn = false
    this.options.onHeard(this.held?.text ?? '')
    // Ждать нечего - ход кончился ничем: слово человека, если было, решилось (ADR 0187).
    if (this.held) this.waitForPause()
    else this.options.onDropped()
  }

  /** Отдать то, что ждёт паузы, сразу: звонок кончается. */
  flush(): void {
    this.cancelRelease()
    this.release()
  }

  /** Новое слово хода - отметка времени: пауза считается от последнего сказанного слова. */
  private noteWords(transcript: string): void {
    const words = wordsOf(transcript).join(' ')

    if (words === this.turnWords) return

    this.turnWords = words
    if (words) this.heardAt = this.options.now()
  }

  private waitForPause(): void {
    this.cancelRelease()

    const left = PAUSE_MS - (this.options.now() - this.heardAt)

    // Flux закрыл ход позже паузы - ждать больше нечего.
    if (left <= 0) {
      this.release()

      return
    }

    this.dropHold = this.options.timer(() => this.release(), left)
  }

  private cancelRelease(): void {
    this.dropHold?.()
    this.dropHold = null
  }

  private release(): void {
    this.dropHold = null

    const held = this.held

    this.held = null
    if (held) this.emit(held)
  }

  private emit(held: Held): void {
    const words = wordsOf(held.text).length
    const confidence = confidenceOf(held.words)

    this.options.onHeard('')

    if (
      (this.options.isAgentBusy() && isBackchannel(held.text)) ||
      (words <= 2 && confidence < NOISE_CONFIDENCE)
    ) {
      this.options.onDropped()

      return
    }

    const asked = askedLanguage(held.text)
    const call = this.language

    if (!asked && confidence < UNCLEAR_CONFIDENCE) {
      this.options.onAside(held.text)

      return
    }

    const known = this.languages
    const isForeignToAll =
      !asked &&
      known.length > 0 &&
      known.every((language) => isForeign(held.text, held.languages, language))

    if (isForeignToAll && !held.addressed) {
      this.options.onAside(held.text)

      return
    }

    // Человек обратился к ИИ на другом своём языке: дальше этот язык - тоже его (ADR 0151).
    if (isForeignToAll) this.learn(pickLanguage('multi', held.languages, held.text, null))

    const language =
      asked ?? call ?? pickLanguage(this.options.mode, held.languages, held.text, null)

    // Человек попросил другой язык: прежний остаётся его языком - на нём он говорил с ИИ.
    if (call && language !== call && !this.also.includes(call)) this.also.push(call)

    this.language = language
    this.options.onUtterance({ text: held.text, language })
  }

  private learn(language: VoiceLanguage): void {
    if (language !== this.language && !this.also.includes(language)) this.also.push(language)
  }
}
