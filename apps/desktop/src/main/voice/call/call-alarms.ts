import type { Timer } from './utterances'

/** После стольких минут тишины звонок спрашивает «ты ещё тут?» (spec, «Долго никто не говорит»). */
export const SILENCE_MS = 10 * 60_000
/** Столько ждать ответа на «ты ещё тут?», потом положить трубку. */
const GOODBYE_MS = 60_000
/** Агент работает молча дольше этого - тихий сигнал «я ещё тут», и так же дальше. */
const STILL_HERE_MS = 15_000
/**
 * После показа столько тишины после слов ИИ - и звонок кладёт трубку сам (ADR 0151): показ
 * кончился, ИИ договорил, а человек молчит - разговор окончен, а не ждёт десять минут.
 */
export const AFTER_SHOW_MS = 5_000

/**
 * Будильники звонка: долгая тишина, прощание после «ты ещё тут?», тихий сигнал, пока агент
 * работает молча, ожидание пропавшей связи, тишина после показа и слово человека, которое не
 * решилось (ADR 0187).
 */
export type CallAlarm = 'silence' | 'goodbye' | 'tone' | 'line' | 'afterShow' | 'floor'

/** Будильники звонка по имени: у каждого не больше одного, сработавший забывается сам. */
export class CallAlarms {
  private readonly cancels = new Map<CallAlarm, () => void>()

  constructor(private readonly timer: Timer) {}

  arm(name: CallAlarm, run: () => void, ms: number): void {
    this.disarm(name)
    this.cancels.set(
      name,
      this.timer(() => {
        this.cancels.delete(name)
        run()
      }, ms),
    )
  }

  disarm(name: CallAlarm): void {
    this.cancels.get(name)?.()
    this.cancels.delete(name)
  }

  has(name: CallAlarm): boolean {
    return this.cancels.has(name)
  }

  /** Звонок кончился: ни один будильник больше не звенит. */
  clear(): void {
    for (const cancel of this.cancels.values()) cancel()

    this.cancels.clear()
  }
}

export type CallWatchOptions = {
  alarms: CallAlarms
  /** Агент свободен и звонок не на паузе: только тогда долгая тишина - повод спросить. */
  isIdle: () => boolean
  /** Агент работает молча (думает или выполняет), и тихий сигнал включён в настройках. */
  needsTone: () => boolean
  /** Спросить вслух «ты ещё тут?». */
  askStillThere: () => void
  /** Положить трубку по тишине. */
  hangUp: () => void
  /** Тихий сигнал конечной точке. */
  tone: () => void
  /**
   * Звонок после показа и сейчас тих (ADR 0151): показ кончился, агент свободен и договорил,
   * человек молчит, звонок его слышит (не пауза, микрофон включён), реплика не ждёт агента.
   */
  isQuietAfterShow: () => boolean
  /** Положить трубку после показа. */
  showDone: () => void
}

/**
 * Сторожа звонка на его будильниках: долгая тишина - «ты ещё тут?», потом трубка; агент работает
 * молча - тихий сигнал раз в STILL_HERE_MS; после показа - трубка через AFTER_SHOW_MS тишины.
 * Пауза звонка (ADR 0150) тишину не копит.
 */
export class CallWatch {
  constructor(private readonly options: CallWatchOptions) {}

  /** Человек заговорил, звонок начался или продолжился: тишина считается заново. */
  silence(): void {
    const { alarms, isIdle, askStillThere, hangUp } = this.options

    alarms.disarm('goodbye')
    alarms.arm(
      'silence',
      () => {
        if (!isIdle()) return this.silence()

        askStillThere()
        alarms.arm('goodbye', hangUp, GOODBYE_MS)
      },
      SILENCE_MS,
    )
  }

  /** Пауза звонка: тишина на ней - не тишина звонка, ни вопроса, ни трубки по ней. */
  rest(): void {
    this.options.alarms.disarm('silence')
    this.options.alarms.disarm('goodbye')
  }

  /**
   * Звонок поменялся, а показ уже был (ADR 0151): всё тихо - через AFTER_SHOW_MS трубка; кто-то
   * заговорил, агент взялся за работу или звонок встал на паузу - срок снимается и начнётся заново.
   */
  afterShow(): void {
    const { alarms, isQuietAfterShow, showDone } = this.options

    if (!isQuietAfterShow()) {
      alarms.disarm('afterShow')

      return
    }

    if (alarms.has('afterShow')) return

    alarms.arm('afterShow', () => (isQuietAfterShow() ? showDone() : undefined), AFTER_SHOW_MS)
  }

  /**
   * Звонок поменялся: тихий сигнал, пока агент работает молча; заговорил или освободился - сигнал
   * не нужен.
   */
  work(): void {
    const { alarms, needsTone, tone } = this.options

    if (!needsTone()) {
      alarms.disarm('tone')

      return
    }

    if (alarms.has('tone')) return

    alarms.arm(
      'tone',
      () => {
        tone()
        this.work()
      },
      STILL_HERE_MS,
    )
  }
}
