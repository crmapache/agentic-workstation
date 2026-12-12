import { readLanguage, textLanguage } from '@shared/text-language'
import type { VoiceRegion, VoiceLanguage } from '@shared/voice'

import type { DeepgramDial } from '../deepgram/deepgram-link'
import type { FluxSpeak, SpeakEvent } from '../deepgram/flux-speak'
import { speakableLines } from '../speech/speakable'
import type { Answer, SpokenAnswer } from './mouth-answer'
import { rewind, heardOf, spokenOf, newAnswer, audibleAnswer, HEARD_SLACK_MS } from './mouth-answer'
import type { SaidNow } from './mouth-echo'
import { MouthEcho } from './mouth-echo'
import type { FloorHeard } from './mouth-floor'
import { MouthFloor } from './mouth-floor'
import { MouthSpeakers } from './mouth-speakers'
import { MouthStream } from './mouth-stream'
import { SpokenWaiters } from './spoken-waiters'
import type { Timer } from './utterances'
import type { VoiceEndpoint } from './voice-endpoint'

/** Конечная точка не сообщила, что дослушано, - считать ответ прозвучавшим через столько сверх. */
const DRAIN_GRACE_MS = 400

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
  /** Зазвучал ответ модели, а не фраза самого звонка (ADR 0187). */
  onReply?: (() => void) | undefined
  /** Ответ ленты синтезирован целиком, без обрыва: его звук - в запас чтения вслух. */
  onSpoken?: ((spoken: SpokenAnswer) => void) | undefined
}

/**
 * Рот звонка: ответы агента - в Flux TTS по фразам, звук - конечной точке кадрами эпохи;
 * дослушано ли, говорит конечная точка. Перебили словом остановки - Interrupt на месте, которое
 * человек слышит, новая эпоха и отчёт, что он успел услышать. Пауза звонка (ADR 0150) и слово
 * человека (ADR 0187) - тишина сразу, ответы ждут с оборванного предложения: после паузы - до
 * продолжения, после слова - до решения, что сказал человек.
 */
export class CallMouth {
  private readonly speakers: MouthSpeakers
  private answers: Answer[] = []
  private readonly stream: MouthStream
  private speaking = false
  /** Что из сказанного может звучать из колонок: проверка эха. */
  private readonly echo: MouthEcho
  private cutting: Answer | null = null
  /** Оборванные ответы: агент может дописывать их ещё секунду, озвучивать нельзя. */
  private readonly silenced = new Set<string>()
  private cancelDrain: (() => void) | null = null
  private speed: number
  /** Рот погашен (конец звонка): синтез больше не открывается, что бы ни пришло. */
  private stopped = false
  /** Звонок на паузе: ответы копятся во рту, синтез закрыт до продолжения. */
  private paused = false
  /** Человек говорит: ответы копятся во рту, синтез закрыт до решения (ADR 0187). */
  private readonly floor = new MouthFloor()
  /** Кто ждёт, пока прозвучат ответы, которые рот держал в момент вопроса (drained). */
  private readonly waiters = new SpokenWaiters()

  constructor(private readonly options: CallMouthOptions) {
    this.speed = options.speed
    this.stream = new MouthStream(options.endpoint)
    this.echo = new MouthEcho(options.timer)
    this.speakers = new MouthSpeakers({
      ...options,
      onEvent: (voice, speaker, event) => this.event(voice, speaker, event),
    })
  }

  /** Скорость речи на лету (spec: «скорость и перебивание можно менять на лету»). */
  setSpeed(speed: number): void {
    this.speed = speed
    this.speakers.setSpeed(speed)

    // Ответ, который звучал на двух скоростях, ни одной из них не соответствует.
    for (const answer of this.answers) answer.pcm = null
  }

  get isSpeaking(): boolean {
    return this.speaking
  }

  /**
   * Рот держит слова модели, пока человек говорит (ADR 0187): агент заговорил бы поверх него, для
   * ушей он занят - «угу» не реплика. Свои фразы звонка («понял») не в счёт.
   */
  get holds(): boolean {
    return this.floor.isOn && this.answers.some((answer) => !answer.own)
  }

  /** Что из сказанного может звучать из колонок сейчас - для проверки эха (MouthEcho). */
  get recentlySaid(): SaidNow {
    return this.echo.said(this.answers, this.stream.playedMs)
  }

  /**
   * Прозвучит ли всё, что рот держит сейчас (такт показа Walkthrough, ADR 0134), или один этот
   * ответ (itemId - фраза инструмента показа, ADR 0135): true - дослушано, false - оборвано
   * (перебили, «Стоп», конец звонка). Пауза звонка не обрыв: ждут и её, ответ дозвучит после.
   * Человек говорит - ждут и решения (ADR 0187): реплика - false, эхо или «угу» - ждут голоса
   * дальше. Ответы, начатые после вопроса, не ждутся: модель уже пишет следующую фразу. Держать
   * нечего (дослушанный ответ рот забывает) - сразу true.
   */
  drained(itemId?: string): Promise<boolean> {
    if (this.stopped || this.silenced.has(itemId ?? '')) return Promise.resolve(false)

    const held = this.answers.filter((answer) => !itemId || answer.itemId === itemId)
    const ids = new Set(held.map((answer) => answer.itemId))

    const floorId = itemId ? null : this.floor.id

    if (floorId) ids.add(floorId)

    return this.waiters.wait(ids)
  }

  /** Открыть синтез голоса заранее, чтобы первая фраза не ждала рукопожатия. */
  warm(language: VoiceLanguage): void {
    if (this.stopped || this.paused) return

    this.speakers.of(this.options.voices[language]).warm()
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
      answer = this.open(itemId, null, false)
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

  /**
   * Сказать фразу отдельным ответом, на её языке: фразу инструмента показа или самого звонка
   * (own - разрешение, «ты ещё тут?», «понял»; её звук не ответ модели на реплику).
   */
  say(id: string, text: string, language: VoiceLanguage, own = false): void {
    if (this.stopped || this.silenced.has(id)) return
    if (this.answers.some((known) => known.itemId === id)) return

    const answer = this.open(id, language, own)

    answer.waiting.push(...answer.feed.take(text, false))
    this.speak(answer, false)
  }

  /** Конечная точка сообщила, сколько эпохи проиграно. */
  played(epoch: number, ms: number): void {
    if (this.stream.report(epoch, ms)) this.settle()
  }

  /**
   * Слово остановки или кнопка «Стоп»: оборвать то, что звучит, на месте, которое человек слышит;
   * всё, что ждало (и ответы, у которых звука ещё нет), - выкинуть. Новая эпоха - конечная точка
   * сбрасывает непроигранное. Что услышано, говорит Deepgram, пока ход ещё синтезируется; ход уже
   * весь у нас - считаем сами по доле проигранного. always - кнопка «Стоп»: новая эпоха и сигнал
   * конечной точке, даже если рот считает, что всё уже прозвучало, - конечная точка могла ещё
   * играть хвост, а телефон, замолчавший у себя по нажатию, ждёт новой эпохи.
   */
  cut(always = false): void {
    if (!always && this.answers.length === 0 && !this.speaking) return

    // «Стоп», пока человек говорит: ждавшие его слова узнают об обрыве, а новое ждёт и дальше.
    const floor = this.floor.renew()

    if (floor) this.silenced.add(floor.id)
    this.report(floor?.heard ?? null)

    const heard = audibleAnswer(this.answers, this.stream.playedMs)
    const offset = heard ? Math.max(0, this.stream.playedMs - heard.streamStart) : 0
    const heardVoice = heard?.voice ?? null
    const askDeepgram =
      heard !== null && !heard.done && !!heardVoice && !!this.speakers.get(heardVoice)?.busy

    for (const [voice, speaker] of this.speakers.entries()) {
      if (askDeepgram && voice === heardVoice) speaker.interrupt(heard.sessionStart + offset)
      else if (speaker.busy) this.speakers.close(voice)
    }

    for (const answer of this.answers) this.silenced.add(answer.itemId)

    // Своя фраза звонка («понял») - не ответ модели: что из неё услышано, модели не нужно.
    this.cutting = askDeepgram && !heard.own ? heard : null
    if (heard && !askDeepgram) this.report(this.heardIn(heard))
    this.answers = []
    this.stream.restart()
    this.setSpeaking(false)
    this.wake()
  }

  /**
   * Человек заговорил (ADR 0187): рот замолкает сразу, как на паузе, и держит ответы с начала
   * оборванного предложения, новые копятся за ними. Решит его реплика: release - договорить, drop -
   * выбросить. true - он заговорил поверх звучащего ответа, а не в тишине.
   */
  hold(): boolean {
    const audible = this.paused ? null : audibleAnswer(this.answers, this.stream.playedMs)

    if (this.stopped || !this.floor.take(audible && this.heardIn(audible))) return false

    const cutIn = this.speaking

    // Говорить нечего (и Interrupt слова остановки ещё ждёт ответа Deepgram) - глушить нечего.
    if (!this.paused && (this.speaking || this.answers.length > 0)) this.hush()

    return cutIn
  }

  /** Это было не слово человека (эхо, «угу», чужая речь): договорить с оборванного предложения. */
  release(): void {
    if (!this.floor.end()) return

    this.speakHeld()
    this.wake()
  }

  /**
   * Человек сказал своё (ADR 0187): недосказанное и написанное за его реплику не звучит, модели -
   * что он успел услышать; кто ждал этих слов, узнаёт об обрыве.
   */
  drop(): void {
    const floor = this.floor.end()

    if (!floor) return

    this.silenced.add(floor.id)

    for (const answer of this.answers) this.silenced.add(answer.itemId)

    this.answers = []
    this.report(floor.heard)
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
    this.hush()
  }

  /** Продолжение: ответы звучат с того места, где их оборвала пауза, новые - за ними. */
  resume(): void {
    if (!this.paused || this.stopped) return

    this.paused = false
    // Конечная точка могла за паузу проиграть хвост прежней эпохи (телефон с погасшим экраном).
    this.stream.restart()
    this.speakHeld()
  }

  stop(): void {
    this.stopped = true
    this.cancelDrain?.()
    this.speakers.closeAll()
    this.answers = []
    this.waiters.cancel()
  }

  /**
   * Замолчать сразу и держать ответы с начала оборванного предложения: пауза звонка и слово
   * человека. Синтез закрыт, новая эпоха - конечная точка выкидывает непроигранное.
   */
  private hush(): void {
    this.cancelDrain?.()
    this.cancelDrain = null
    this.speakers.closeAll()
    this.cutting = null
    this.answers = this.answers.flatMap((answer) => rewind(answer, this.stream.playedMs) ?? [])
    this.stream.restart()
    this.setSpeaking(false)
    this.wake()
  }

  /** Рот снова может говорить (пауза снята, слово человека решилось): держанное - в синтез. */
  private speakHeld(): void {
    if (this.paused || this.floor.isOn || this.stopped) return

    for (const answer of [...this.answers]) this.speak(answer, !answer.closed)
  }

  /** Что человек услышал из ответа; своя фраза звонка - не ответ модели, ей это не нужно. */
  private heardIn(answer: Answer): FloorHeard | null {
    return answer.own
      ? null
      : { itemId: answer.itemId, text: heardOf(answer, this.stream.playedMs) }
  }

  /** Модели - что человек успел услышать из ответа, который оборвали. */
  private report(heard: FloorHeard | null): void {
    if (heard?.text) this.options.onCut(heard.itemId, heard.text)
  }

  /** Новый ответ; language - язык известен заранее (фраза звонка), иначе его решит текст. */
  private open(itemId: string, language: VoiceLanguage | null, own: boolean): Answer {
    const answer = newAnswer(itemId, this.speed, own)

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
      this.forget(answer)

      return
    }

    // Пауза или слово человека: фразы ждут в waiting, конец текста помечен - синтез продолжит потом.
    if (this.paused || this.floor.isOn) {
      if (!streaming) answer.closed = true

      return
    }

    const speaker = this.speakers.of(voice)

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

  /** Событие текущего синтеза голоса: закрытый (пауза, перебивание) рту уже не говорит. */
  private event(voice: string, speaker: FluxSpeak, event: SpeakEvent): void {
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
      answer.streamStart = this.stream.sentMs
      this.setSpeaking(true)
      if (!answer.own) this.options.onReply?.()
    } else if (event.kind === 'audio') {
      answer.audioMs += this.stream.play(event.pcm)
      answer.pcm?.push(event.pcm)
    } else {
      answer.done = true

      const spoken = spokenOf(answer)

      if (spoken) this.options.onSpoken?.(spoken)
      this.settle()
    }
  }

  /** Всё прозвучавшее и дослушанное - убрать; ничего не осталось - звонок замолчал. */
  private settle(): void {
    const isHeard = (answer: Answer) =>
      answer.done && this.stream.playedMs >= answer.streamStart + answer.audioMs - HEARD_SLACK_MS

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
      const left = Math.max(0, this.stream.sentMs - this.stream.playedMs) + DRAIN_GRACE_MS

      this.cancelDrain = this.options.timer(() => {
        this.stream.drain()
        this.settle()
      }, left)
    }
  }

  /** Синтез голоса оборвался посреди ответа: его ответы недоговорены и больше не звучат. */
  private lost(voice: string): void {
    this.speakers.forget(voice)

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

  /** Ответ, которому нечего сказать, уходит из рта. */
  private forget(answer: Answer): void {
    this.answers = this.answers.filter((known) => known !== answer)
    if (this.answers.length === 0) this.setSpeaking(false)
    this.wake()
  }

  /**
   * Ответы ушли из рта: тот, кто ждал их все, узнаёт, прозвучали они или их оборвали. Слово
   * человека держит ждущих, пока оно не решится (ADR 0187).
   */
  private wake(): void {
    const left = new Set(this.answers.map((answer) => answer.itemId))

    const floorId = this.floor.id

    if (floorId) left.add(floorId)

    this.waiters.wake(left, this.silenced)
  }

  private setSpeaking(speaking: boolean): void {
    if (speaking) this.echo.goOn()
    else this.echo.fade()

    if (this.speaking === speaking) return

    this.speaking = speaking
    this.options.onSpeaking(speaking)
  }
}
