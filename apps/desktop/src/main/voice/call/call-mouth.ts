import { readLanguage, textLanguage } from '@shared/text-language'
import type { VoiceRegion, VoiceLanguage } from '@shared/voice'

import type { SampleRequest } from '../voice-samples'
import type { DeepgramDial } from '../deepgram/deepgram-link'
import type { SpeakEvent } from '../deepgram/flux-speak'
import { FluxSpeak, PLAY_BYTES_PER_MS } from '../deepgram/flux-speak'
import { speakableLines } from '../speech/speakable'
import type { Answer } from './mouth-answer'
import { rewind, heardPart, newAnswer, HEARD_SLACK_MS } from './mouth-answer'
import { MouthEcho } from './mouth-echo'
import { SpokenWaiters } from './spoken-waiters'
import type { Timer } from './utterances'
import type { VoiceEndpoint } from './voice-endpoint'

/** Конечная точка не сообщила, что дослушано, - считать ответ прозвучавшим через столько сверх. */
const DRAIN_GRACE_MS = 400

/** Ответ, который прозвучал целиком: его звук годится кнопке «Прочитать вслух». */
export type SpokenAnswer = SampleRequest & { pcm: Uint8Array }

export type CallMouthOptions = {
  key: string
  region: VoiceRegion
  speed: number
  voices: Record<VoiceLanguage, string>
  dial: DeepgramDial
  timer: Timer
  endpoint: VoiceEndpoint
  /** Звонок заговорил или замолчал. */
  onSpeaking: (speaking: boolean) => void
  /** Ответ оборван: что из него успело прозвучать. */
  onCut: (itemId: string, spoken: string) => void
  /** Ответ ленты синтезирован целиком, без обрыва: его звук - в запас чтения вслух. */
  onSpoken?: ((spoken: SpokenAnswer) => void) | undefined
}

/**
 * Рот звонка: ответы агента - в Flux TTS по фразам, звук - конечной точке кадрами эпохи;
 * дослушано ли, говорит конечная точка. Перебили - Interrupt на месте, которое человек
 * слышит, новая эпоха и отчёт, что он успел услышать. Пауза звонка (ADR 0150) - тишина сразу,
 * ответы ждут продолжения с оборванного предложения.
 */
export class CallMouth {
  private readonly speakers = new Map<string, FluxSpeak>()
  private answers: Answer[] = []
  private epoch = 0
  private frame = 0
  private sentMs = 0
  private playedMs = 0
  private speaking = false
  /** Что из сказанного может звучать из колонок: проверка эха. */
  private readonly echo = new MouthEcho()
  private cutting: Answer | null = null
  /** Оборванные ответы: агент может дописывать их ещё секунду, озвучивать нельзя. */
  private readonly silenced = new Set<string>()
  private cancelDrain: (() => void) | null = null
  private speed: number
  /** Рот погашен (конец звонка): синтез больше не открывается, что бы ни пришло. */
  private stopped = false
  /** Звонок на паузе: ответы копятся во рту, синтез закрыт до продолжения. */
  private paused = false
  /** Кто ждёт, пока прозвучат ответы, которые рот держал в момент вопроса (drained). */
  private readonly waiters = new SpokenWaiters()

  constructor(private readonly options: CallMouthOptions) {
    this.speed = options.speed
  }

  /** Скорость речи на лету (spec: «скорость и перебивание можно менять на лету»). */
  setSpeed(speed: number): void {
    this.speed = speed

    for (const speaker of this.speakers.values()) speaker.setSpeed(speed)

    // Ответ, который звучал на двух скоростях, ни одной из них не соответствует.
    for (const answer of this.answers) answer.pcm = null
  }

  get isSpeaking(): boolean {
    return this.speaking
  }

  /** Что из сказанного может звучать из колонок сейчас - для проверки эха (MouthEcho). */
  get recentlySaid(): string {
    return this.echo.text(this.answers, this.playedMs)
  }

  /**
   * Прозвучит ли всё, что рот держит сейчас (такт показа Walkthrough, ADR 0134), или один этот
   * ответ (itemId - фраза инструмента показа, ADR 0135): true - дослушано, false - оборвано
   * (перебили, «Стоп», конец звонка). Пауза звонка не обрыв: ждут и её, ответ дозвучит после.
   * Ответы, начатые после вопроса, не ждутся: модель уже пишет следующую фразу. Держать нечего
   * (дослушанный ответ рот забывает) - сразу true.
   */
  drained(itemId?: string): Promise<boolean> {
    if (this.stopped || this.silenced.has(itemId ?? '')) return Promise.resolve(false)

    const held = this.answers.filter((answer) => !itemId || answer.itemId === itemId)

    return this.waiters.wait(new Set(held.map((answer) => answer.itemId)))
  }

  /** Открыть синтез голоса заранее, чтобы первая фраза не ждала рукопожатия. */
  warm(language: VoiceLanguage): void {
    if (this.stopped || this.paused) return

    this.speakerOf(this.options.voices[language]).warm()
  }

  /**
   * Текст ответа подрос (или закончился): законченные фразы - в синтез. Голос - по языку текста
   * ответа (ADR 0106), а не реплики человека: распознавание ошибается в языке, и русский ответ
   * звучал португальским голосом. Пока ответ пишется и улик языка мало («Ok.»), фразы ждут
   * продолжения; ничья и пустой текст - язык реплики (hint).
   */
  answer(itemId: string, text: string, streaming: boolean, hint: VoiceLanguage): void {
    if (this.stopped || this.silenced.has(itemId)) return

    let answer = this.answers.find((known) => known.itemId === itemId)

    if (!answer) {
      if (!text.trim()) return
      answer = this.open(itemId, null)
    }

    if (answer.closed) return

    answer.waiting.push(...answer.feed.take(text, streaming))

    if (!answer.voice) {
      const speakable = speakableLines(text).join(' ')

      if (streaming && !readLanguage(speakable).sure) return

      this.choose(answer, textLanguage(speakable, hint))
      answer.pcm = []
    }

    this.speak(answer, streaming)
  }

  /** Сказать фразу от звонка (разрешение, «ты ещё тут?») - отдельным ответом, на её языке. */
  say(id: string, text: string, language: VoiceLanguage): void {
    if (this.stopped || this.silenced.has(id)) return
    if (this.answers.some((known) => known.itemId === id)) return

    const answer = this.open(id, language)

    answer.waiting.push(...answer.feed.take(text, false))
    this.speak(answer, false)
  }

  /** Конечная точка сообщила, сколько эпохи проиграно. */
  played(epoch: number, ms: number): void {
    if (epoch !== this.epoch) return

    this.playedMs = Math.max(this.playedMs, ms)
    this.settle()
  }

  /**
   * Человек перебил: оборвать то, что звучит, на месте, которое он слышит; всё, что ждало (и
   * ответы, у которых звука ещё нет), - выкинуть. Новая эпоха - конечная точка сбрасывает
   * непроигранное. Что услышано, говорит Deepgram, пока ход ещё синтезируется; ход уже весь у нас -
   * считаем сами по доле проигранного. always - кнопка «Стоп»: новая эпоха и сигнал конечной
   * точке, даже если рот считает, что всё уже прозвучало, - конечная точка могла ещё играть
   * хвост, а телефон, замолчавший у себя по нажатию, ждёт новой эпохи.
   */
  cut(always = false): void {
    if (!always && this.answers.length === 0 && !this.speaking) return

    const heard =
      this.answers.find(
        (answer) => answer.started && this.playedMs < answer.streamStart + answer.audioMs,
      ) ??
      this.answers.find((answer) => answer.started) ??
      null
    const offset = heard ? Math.max(0, this.playedMs - heard.streamStart) : 0
    const heardVoice = heard?.voice ?? null
    const askDeepgram =
      heard !== null && !heard.done && !!heardVoice && !!this.speakers.get(heardVoice)?.busy

    for (const [voice, speaker] of this.speakers) {
      if (askDeepgram && voice === heardVoice) speaker.interrupt(heard.sessionStart + offset)
      else if (speaker.busy) {
        speaker.stop()
        this.speakers.delete(voice)
      }
    }

    for (const answer of this.answers) this.silenced.add(answer.itemId)

    this.cutting = askDeepgram ? heard : null
    if (heard && !askDeepgram) {
      const said = heard.sent.join(' ')

      this.options.onCut(heard.itemId, heardPart(said, offset / Math.max(1, heard.audioMs)))
    }
    this.answers = []
    this.restart()
    this.setSpeaking(false)
    this.wake()
  }

  /**
   * Пауза звонка (ADR 0150): звук у конечной точки обрывается сразу - новая эпоха, - синтез
   * закрывается. Ответы остаются во рту с начала оборванного предложения (rewind), новые копятся
   * за ними; кто ждёт их (такт показа), ждёт до продолжения, а не узнаёт об обрыве.
   */
  pause(): void {
    if (this.paused || this.stopped) return

    this.paused = true
    this.cancelDrain?.()
    this.cancelDrain = null

    for (const speaker of this.speakers.values()) speaker.stop()

    this.speakers.clear()
    this.cutting = null
    this.answers = this.answers.flatMap((answer) => rewind(answer, this.playedMs) ?? [])
    this.restart()
    this.setSpeaking(false)
    this.wake()
  }

  /** Продолжение: ответы звучат с того места, где их оборвала пауза, новые - за ними. */
  resume(): void {
    if (!this.paused || this.stopped) return

    this.paused = false
    // Конечная точка могла за паузу проиграть хвост прежней эпохи (телефон с погасшим экраном).
    this.restart()

    for (const answer of [...this.answers]) this.speak(answer, !answer.closed)
  }

  stop(): void {
    this.stopped = true
    this.cancelDrain?.()

    for (const speaker of this.speakers.values()) speaker.stop()

    this.speakers.clear()
    this.answers = []
    this.waiters.cancel()
  }

  /** Новый ответ; language - язык известен заранее (фраза звонка), иначе его решит текст. */
  private open(itemId: string, language: VoiceLanguage | null): Answer {
    const answer = newAnswer(itemId, this.speed)

    if (language) this.choose(answer, language)

    this.answers.push(answer)

    return answer
  }

  private choose(answer: Answer, language: VoiceLanguage): void {
    answer.language = language
    answer.voice = this.options.voices[language]
  }

  /** Ждавшие фразы - в синтез голоса ответа; текст кончился - конец хода. Нечего сказать - мимо. */
  private speak(answer: Answer, streaming: boolean): void {
    const { voice } = answer

    if (!voice) return

    if (!streaming && answer.sent.length === 0 && answer.waiting.length === 0) {
      // Ни одной фразы (только код или таблица) - и звучать нечему.
      this.drop(answer)

      return
    }

    // Пауза: фразы ждут в waiting, конец текста помечен - синтез продолжит с resume.
    if (this.paused) {
      if (!streaming) answer.closed = true

      return
    }

    const speaker = this.speakerOf(voice)

    for (const sentence of answer.waiting) {
      speaker.say(sentence)
      answer.sent.push(sentence)
    }

    answer.waiting = []

    if (!streaming) {
      answer.closed = true
      speaker.finish()
    }
  }

  private speakerOf(voice: string): FluxSpeak {
    const known = this.speakers.get(voice)

    if (known) return known

    const { key, region, dial, timer } = this.options
    const speaker: FluxSpeak = new FluxSpeak({
      key,
      region,
      voice,
      speed: this.speed,
      dial,
      timer,
      onEvent: (event) => this.event(voice, speaker, event),
    })

    this.speakers.set(voice, speaker)

    return speaker
  }

  private event(voice: string, speaker: FluxSpeak, event: SpeakEvent): void {
    // Синтез уже закрыт (пауза, перебивание): его опоздавший звук - не звук нового ответа.
    if (this.speakers.get(voice) !== speaker) return

    if (event.kind === 'interrupted') {
      const cut = this.cutting

      this.cutting = null
      if (cut) this.options.onCut(cut.itemId, event.spoken)

      return
    }

    if (event.kind === 'lost') return this.lost(voice)

    const answer =
      event.kind === 'started'
        ? this.answers.find((known) => known.voice === voice && !known.started)
        : this.answers.find((known) => known.voice === voice && known.started && !known.done)

    if (!answer) return

    if (event.kind === 'started') {
      answer.started = true
      answer.sessionStart = speaker.position
      answer.streamStart = this.sentMs
      this.setSpeaking(true)
    } else if (event.kind === 'audio') {
      const ms = event.pcm.byteLength / PLAY_BYTES_PER_MS

      this.options.endpoint.play(event.pcm, this.epoch, this.frame)
      this.frame += 1
      this.sentMs += ms
      answer.audioMs += ms
      answer.pcm?.push(event.pcm)
    } else {
      answer.done = true
      this.keep(answer)
      this.settle()
    }
  }

  /** Ответ синтезирован целиком: звук - в запас чтения вслух, если он годится. */
  private keep(answer: Answer): void {
    const { pcm, language, voice, speed } = answer
    const said = answer.sent.join(' ')

    answer.pcm = null

    if (!pcm || pcm.length === 0 || !language || !voice || !said) return

    this.options.onSpoken?.({ language, voice, speed, text: said, pcm: Buffer.concat(pcm) })
  }

  /** Всё прозвучавшее и дослушанное - убрать; ничего не осталось - звонок замолчал. */
  private settle(): void {
    const isHeard = (answer: Answer) =>
      answer.done && this.playedMs >= answer.streamStart + answer.audioMs - HEARD_SLACK_MS

    this.echo.keep(this.answers.filter(isHeard))
    this.answers = this.answers.filter((answer) => !isHeard(answer))
    this.cancelDrain?.()
    this.cancelDrain = null
    this.wake()

    if (this.answers.length === 0) {
      this.setSpeaking(false)

      return
    }

    // Конечная точка молчит о проигранном (окно свёрнуто) - не висеть в «говорю» вечно.
    if (this.answers.every((answer) => answer.done)) {
      const left = Math.max(0, this.sentMs - this.playedMs) + DRAIN_GRACE_MS

      this.cancelDrain = this.options.timer(() => {
        this.playedMs = this.sentMs
        this.settle()
      }, left)
    }
  }

  /** Синтез голоса оборвался посреди ответа: его ответы недоговорены и больше не звучат. */
  private lost(voice: string): void {
    this.speakers.delete(voice)

    for (const answer of this.answers) {
      if (answer.voice === voice && !answer.done) this.silenced.add(answer.itemId)
    }

    // Что синтез успел отдать, конечная точка доигрывает: пока звонок говорит дальше, эхо этого
    // ещё в колонках.
    this.echo.keep(
      this.answers.filter((answer) => answer.started && this.silenced.has(answer.itemId)),
    )
    this.answers = this.answers.filter((answer) => !this.silenced.has(answer.itemId))
    this.settle()
  }

  private drop(answer: Answer): void {
    this.answers = this.answers.filter((known) => known !== answer)
    if (this.answers.length === 0) this.setSpeaking(false)
    this.wake()
  }

  /** Ответы ушли из рта: тот, кто ждал их все, узнаёт, прозвучали они или их оборвали. */
  private wake(): void {
    this.waiters.wake(new Set(this.answers.map((answer) => answer.itemId)), this.silenced)
  }

  /** Новая эпоха с начала: конечная точка сбрасывает всё непроигранное прежней. */
  private restart(): void {
    this.epoch += 1
    this.frame = 0
    this.sentMs = 0
    this.playedMs = 0
    this.options.endpoint.cue({ kind: 'stopPlayback', epoch: this.epoch })
  }

  private setSpeaking(speaking: boolean): void {
    if (!speaking) this.echo.clear()

    if (this.speaking === speaking) return

    this.speaking = speaking
    this.options.onSpeaking(speaking)
  }
}
