import type { Answer } from './mouth-answer'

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
 * Что из сказанного звонком может звучать из колонок сейчас - для проверки эха (уши звонка не
 * принимают его за человека). Не то, что ушло в синтез: фразы показа Walkthrough уходят туда
 * пачкой, и звучащая фраза оказывалась старше последних отправленных - звонок принимал свой голос
 * за человека и обрывал себя. Считается по месту, до которого конечная точка доиграла.
 */
export class MouthEcho {
  /** Фразы ответов, которые дозвучали с начала этой речи: эхо хода тянется и через них. */
  private sounded: string[] = []

  /** Ответы дозвучали или доигрывают последний звук: их фразы - в проверку эха этой речи. */
  keep(answers: readonly Answer[]): void {
    const sentences = answers.flatMap((answer) => answer.sent)

    if (sentences.length > 0) this.sounded = [...this.sounded, ...sentences].slice(-ECHO_SENTENCES)
  }

  /** Речь кончилась: эхо прежней уже отзвучало, следующая проверяется по своим словам. */
  clear(): void {
    this.sounded = []
  }

  /**
   * Дозвучавшее с начала речи и ответы рта, которые звучат (answers - по порядку, playedMs - до
   * какого места эпохи доиграла конечная точка). Звучит первый начатый ответ - дослушанные рот
   * забывает - и те, до чьего звука конечная точка уже дошла; начатые синтезом, но ждущие в
   * буфере, - ещё нет.
   */
  text(answers: readonly Answer[], playedMs: number): string {
    const playing = answers
      .filter((answer) => answer.started)
      .filter((answer, index) => index === 0 || answer.streamStart <= playedMs + AUDIBLE_LEAD_MS)

    return [...this.sounded, ...playing.flatMap((answer) => answer.sent)]
      .slice(-ECHO_SENTENCES)
      .join(' ')
  }
}
