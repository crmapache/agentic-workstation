import type { Answer } from './mouth-answer'
import { sentenceAt, audibleAnswer } from './mouth-answer'
import type { Timer } from './utterances'

/**
 * Сколько прозвучавших фраз держать для проверки эха: ход Flux, который слышит ответ из колонок,
 * тянется через несколько фраз и ответов подряд, но не через десятки.
 */
const ECHO_SENTENCES = 16

/**
 * Звук, который конечная точка, скорее всего, уже играет, хотя ещё не сообщила: проигранное она
 * сообщает раз в 200 мс и держит запас перед первым куском.
 */
const AUDIBLE_LEAD_MS = 1000

/**
 * Сколько эхо речи помнится после того, как она смолкла (ADR 0187): ход Flux, который слышал её из
 * колонок, кончается не сразу - до потолка хода (`EOT_TIMEOUT_MS`) и задержки распознавания. Иначе
 * хвост эха после конца речи уши принимали за человека.
 */
const ECHO_TAIL_MS = 3000

/**
 * Что из сказанного может звучать из колонок, для проверки эха: near - звучащее прямо сейчас,
 * all - всё, через что может тянуться ход Flux (ADR 0187).
 */
export type SaidNow = { near: string; all: string }

/**
 * Что из сказанного звонком может звучать из колонок сейчас - для проверки эха (уши звонка не
 * принимают его за человека). Не то, что ушло в синтез: фразы показа Walkthrough уходят туда
 * пачкой, и звучащая фраза оказывалась старше последних отправленных - звонок принимал свой голос
 * за человека и обрывал себя. Считается по месту, до которого конечная точка доиграла.
 */
export class MouthEcho {
  /** Фразы ответов, которые дозвучали с начала этой речи: эхо хода тянется и через них. */
  private sounded: string[] = []
  private cancelFade: (() => void) | null = null

  constructor(private readonly timer: Timer) {}

  /** Ответы дозвучали или доигрывают последний звук: их фразы - в проверку эха этой речи. */
  keep(answers: readonly Answer[]): void {
    const sentences = answers.flatMap((answer) => answer.sent)

    if (sentences.length > 0) this.sounded = [...this.sounded, ...sentences].slice(-ECHO_SENTENCES)
  }

  /**
   * Речь смолкла: её эхо ещё может прийти хвостом хода Flux, через ECHO_TAIL_MS оно отзвучало, и
   * следующая речь проверяется по своим словам.
   */
  fade(): void {
    if (this.cancelFade) return

    this.cancelFade = this.timer(() => {
      this.cancelFade = null
      this.sounded = []
    }, ECHO_TAIL_MS)
  }

  /** Речь пошла снова, пока помнилось эхо прежней: оно держится, пока звучит и эта. */
  goOn(): void {
    this.cancelFade?.()
    this.cancelFade = null
  }

  /** Звучащее сейчас и всё, через что тянется эхо этой речи (answers и playedMs - как у text). */
  said(answers: readonly Answer[], playedMs: number): SaidNow {
    return { near: this.near(answers, playedMs), all: this.text(answers, playedMs) }
  }

  /**
   * Дозвучавшее с начала речи и ответы рта, которые звучат (answers - по порядку, playedMs - до
   * какого места эпохи доиграла конечная точка). Звучит первый начатый ответ - дослушанные рот
   * забывает - и те, до чьего звука конечная точка уже дошла; начатые синтезом, но ждущие в
   * буфере, - ещё нет.
   */
  private text(answers: readonly Answer[], playedMs: number): string {
    const playing = answers
      .filter((answer) => answer.started)
      .filter((answer, index) => index === 0 || answer.streamStart <= playedMs + AUDIBLE_LEAD_MS)

    return [...this.sounded, ...playing.flatMap((answer) => answer.sent)]
      .slice(-ECHO_SENTENCES)
      .join(' ')
  }

  /**
   * Предложение под местом проигрывания и по соседу с каждой стороны (ADR 0187): Flux пишет слова
   * с опозданием на долю секунды, а конечная точка сообщает проигранное с запасом. С этим, а не со
   * всем сказанным сверяется короткая реплика: частые слова («это», «а», «так») находились в
   * шестнадцати фразах, и человеку нечем было перебить, пока он не скажет третье слово.
   */
  private near(answers: readonly Answer[], playedMs: number): string {
    const audible = audibleAnswer(answers, playedMs)

    if (!audible) return this.sounded.slice(-1).join(' ')

    const ratio = (playedMs - audible.streamStart) / Math.max(1, audible.audioMs)
    const at = sentenceAt(audible.sent, ratio)
    const before = at === 0 ? this.sounded.slice(-1) : []

    return [...before, ...audible.sent.slice(Math.max(0, at - 1), at + 2)].join(' ')
  }
}
