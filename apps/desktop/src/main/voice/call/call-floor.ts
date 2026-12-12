import type { CallAlarms } from './call-alarms'
import type { CallBrain } from './call-brain'
import type { CallMouth } from './call-mouth'
import type { Utterance } from './utterances'
import { isEcho, wordsOf, isStopOnly } from './voice-words'

/**
 * Слово у человека, а он молчит столько и реплики так и нет (Flux не закрыл ход, пропала связь) -
 * агент договаривает: держать его рот вечно нельзя. Больше паузы после слова и потолка хода Flux.
 */
export const FLOOR_QUIET_MS = 6000

/**
 * Короче этого реплику на эхо при решении не проверять: одно-два слова уже сверены со звучащим
 * в момент, когда человек заговорил, а «нет» и «да» найдутся почти в любом прошлом ответе.
 */
const ECHO_MIN_WORDS = 3

export type CallFloorOptions = {
  mouth: () => Pick<CallMouth, 'hold' | 'release' | 'drop' | 'holds' | 'recentlySaid'>
  brain: Pick<CallBrain, 'utterance' | 'awaitsReply'>
  /**
   * Идёт показ на экране: реплика тогда всегда останавливает ход модели - она стоит на шаге показа,
   * и слова человека должны дойти до неё раньше следующего шага, а не вдогонку.
   */
  isShowing: () => boolean
  alarms: CallAlarms
  /** Реплика показу (ADR 0134, 0135): отклик звонка и ответ ожидания; показ забрал её - true. */
  show: (utterance: Utterance) => boolean
}

/**
 * Слово у человека: заговорил ли он поверх звучащего ответа, точно ли это он (слово остановки или
 * обращения) и что звучало, когда он заговорил, - проверить реплику на эхо.
 */
type Taken = { cutIn: boolean; sure: boolean; echo: string }

/**
 * Слово в звонке (ADR 0187). Человек заговорил - рот агента замолкает и держит всё, что звучало и
 * что агент скажет дальше, а показ на экране ждёт (CallMouth.drained). Решает его реплика. Это он -
 * недосказанное выбрасывается, а агент, которого он перебил, который заговорил бы поверх него или
 * ещё не ответил на прошлую реплику, останавливается, и реплика уходит ему сразу. Эхо своего
 * голоса, «угу», шум, чужая речь - агент договаривает с оборванного предложения.
 */
export class CallFloor {
  private taken: Taken | null = null

  constructor(private readonly options: CallFloorOptions) {}

  /**
   * Человек говорит: слово у него, сторож тишины считает заново. sure - он точно обращается к ИИ
   * (слово остановки или обращения), рот уже оборван.
   */
  take(sure = false): void {
    if (this.taken) {
      if (sure) this.taken = { ...this.taken, cutIn: true, sure: true }
    } else {
      const mouth = this.options.mouth()
      const { all: echo } = mouth.recentlySaid
      const cutIn = mouth.hold()

      this.taken = { cutIn: cutIn || sure, sure, echo }
    }

    this.watch()
  }

  /** Живой текст реплики подрос: человек ещё говорит. */
  hearing(): void {
    if (this.taken) this.watch()
  }

  /**
   * Реплика человека. Его - недосказанное не звучит (свои отклики звонка тоже устарели), а агент,
   * который звучал, держал слова или ещё не ответил на прошлую реплику, останавливается. Своё эхо -
   * агент договаривает, реплики нет.
   */
  said(utterance: Utterance): void {
    const taken = this.end()
    const mouth = this.options.mouth()
    const { brain } = this.options

    const words = wordsOf(utterance.text).length

    if (taken && !taken.sure && words >= ECHO_MIN_WORDS && isEcho(utterance.text, taken.echo)) {
      return mouth.release()
    }

    const continues = brain.awaitsReply
    const interrupt =
      (taken?.cutIn ?? false) || mouth.holds || continues || this.options.isShowing()

    mouth.drop()

    if (isStopOnly(utterance.text)) return brain.utterance(utterance)
    if (this.options.show(utterance)) return

    brain.utterance(utterance, { interrupt, continues })
  }

  /** Реплики не вышло: шум, «угу», пустой ход, чужая речь, долгая тишина. Агент договаривает. */
  passed(): void {
    if (this.end()) this.options.mouth().release()
  }

  private end(): Taken | null {
    const { taken } = this

    this.taken = null
    this.options.alarms.disarm('floor')

    return taken
  }

  private watch(): void {
    this.options.alarms.arm('floor', () => this.passed(), FLOOR_QUIET_MS)
  }
}
