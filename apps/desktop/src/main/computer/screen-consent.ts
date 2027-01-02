import type { CapsulePermit } from '@shared/computer'

import type { DeskCall, DeskClock } from './computer-desk.types'
import { ComputerError, asComputerError } from './computer-error'
import {
  ASK_BEAT_MS,
  ASK_ECHO_MS,
  ASK_FULL_MS,
  ASK_LEFT_MS,
  ASK_GUARD_MS,
  ASK_WATCH_MS,
  ASK_SILENT_MS,
  ASK_WAIT_MAX_MS,
  INPUT_JITTER_MS,
  ASK_COUNTDOWN_MS,
} from './computer.constants'

const GO_ON_WITHOUT =
  'Nothing was done. Leave the computer alone until they tell you in the chat to use it: finish ' +
  'what you can without the screen, then say what is left and that you go on once they say so.'

const DECLINED = `The user said not now: they need the screen themselves. ${GO_ON_WITHOUT}`

const UNANSWERED = `The user is at the computer but did not say whether you may take the screen. ${GO_ON_WITHOUT}`

/** Что просьбе об экране нужно от машины: тест обходится без неё. */
export type ConsentPorts = {
  /** Спрашивать ли этот разговор: в показе звонка (ADR 0134) человек сам позвал ИИ на экран. */
  isNeeded: (key: string) => boolean
  /** Сколько мс назад человек трогал мышь или клавиатуру; система не сказала - null. */
  quietMs: () => number | null
  /** Идёт видео или звонок: мышь молчит, а человек на месте. */
  isWatching: () => Promise<boolean>
  /** Мышь человека на капсуле: он сейчас ответит, сжимать её нельзя. */
  isHovered: () => boolean
  /** Вопрос встал, и есть кому его услышать. */
  asked: () => void
}

type Asking = {
  key: string
  permit: CapsulePermit
  /** Последний ввод, о котором просьба знает: позже него - человек здесь. */
  inputAt: number
  isHere: boolean
  /** null - ещё не узнали: до ответа отсчёта нет. */
  isWatching: boolean | null
  watchedAt: number
  /** С какого момента капсула стоит во весь рост и когда кнопки встали на свои места. */
  openedAt: number
  placedAt: number
  settle: (refusal: string | null) => void
}

/**
 * Просьба об экране (ADR 0322): первое действие разговора не трогает ни мышь, ни окна, пока человек
 * не сказал «Start» в капсуле. Никого нет - ввода не было ASK_COUNTDOWN_MS после вопроса - работа
 * начинается сама; шевельнулся - он здесь, и ждут его слова. Ответ - на всю работу разговора, до
 * конца его хода (forget): второй раз за задачу не спрашивают.
 */
export class ScreenConsent {
  private readonly allowed = new Set<string>()
  private asking: Asking | null = null
  private refused: { key: string; at: number; text: string } | null = null

  constructor(
    private readonly ports: ConsentPorts,
    private readonly clock: DeskClock,
    private readonly changed: () => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** Просьба этого разговора, пока она ждёт; нет - null. */
  permitOf(key: string): CapsulePermit | null {
    return this.asking?.key === key ? this.asking.permit : null
  }

  /**
   * Дождаться разрешения; ответ - спрашивали ли сейчас. «Не сейчас», молчание дольше потолка и обрыв
   * вызова - отказ со своей причиной.
   */
  async ask(call: Pick<DeskCall, 'key' | 'step'>, signal: AbortSignal): Promise<boolean> {
    const { key } = call

    if (this.allowed.has(key) || !this.ports.isNeeded(key)) return false

    if (this.refused?.key === key && this.now() - this.refused.at < ASK_ECHO_MS) {
      throw new ComputerError('declined', this.refused.text)
    }

    const refusal = await this.answerTo(call, signal)

    if (refusal !== null) {
      this.refused = { key, at: this.now(), text: refusal }
      throw new ComputerError('declined', refusal)
    }

    this.allowed.add(key)

    return true
  }

  /** Кнопка капсулы. Первые полсекунды после появления и сжатия - не ответ, а случайное нажатие. */
  answer(isAllowed: boolean): void {
    const { asking } = this

    if (!asking || this.now() - asking.placedAt < ASK_GUARD_MS) return

    asking.settle(isAllowed ? null : DECLINED)
  }

  /** Работа разговора кончилась или её остановили: следующая спросит заново. */
  forget(key: string): void {
    this.allowed.delete(key)
  }

  private answerTo(
    { key, step }: Pick<DeskCall, 'key' | 'step'>,
    signal: AbortSignal,
  ): Promise<string | null> {
    return new Promise((resolve, reject) => {
      const at = this.now()
      let timer: unknown = null
      const close = () => {
        this.clock.clearTimeout(timer)
        signal.removeEventListener('abort', aborted)
        this.asking = null
        this.changed()
      }
      const aborted = () => {
        close()
        reject(asComputerError(signal))
      }
      const asking: Asking = {
        key,
        permit: { step, at, startsAt: null, isCompact: false },
        inputAt: at,
        isHere: false,
        isWatching: null,
        watchedAt: at,
        openedAt: at,
        placedAt: at,
        settle: (refusal) => {
          close()
          resolve(refusal)
        },
      }
      const beat = () => {
        this.beat(asking)

        if (this.asking === asking) timer = this.clock.setTimeout(beat, ASK_BEAT_MS)
      }

      if (signal.aborted) return reject(asComputerError(signal))

      signal.addEventListener('abort', aborted, { once: true })
      this.asking = asking
      this.watch(asking)
      this.changed()

      if ((this.ports.quietMs() ?? 0) < ASK_SILENT_MS) this.ports.asked()

      timer = this.clock.setTimeout(beat, ASK_BEAT_MS)
    })
  }

  /** Раз в четверть секунды: здесь ли человек, не пора ли начать самому и не сжаться ли. */
  private beat(asking: Asking): void {
    const now = this.now()
    const quiet = this.ports.quietMs()
    const inputAt = quiet === null ? now : now - quiet

    if (inputAt - asking.inputAt > INPUT_JITTER_MS) {
      asking.inputAt = inputAt
      asking.isHere = true
    }

    if (now - asking.watchedAt >= ASK_WATCH_MS) {
      asking.watchedAt = now
      this.watch(asking)
    }

    const isGone = !asking.isHere || now - asking.inputAt >= ASK_LEFT_MS
    const startsAt =
      isGone && quiet !== null && asking.isWatching === false
        ? (asking.permit.startsAt ?? now + ASK_COUNTDOWN_MS)
        : null

    if (startsAt !== null && now >= startsAt) return asking.settle(null)
    if (now - asking.permit.at >= ASK_WAIT_MAX_MS) return asking.settle(UNANSWERED)

    this.place(asking, startsAt, now)
  }

  /** Отсчёт виден только в полной капсуле: сжатая раскрывается, когда он пошёл. */
  private place(asking: Asking, startsAt: number | null, now: number): void {
    const { permit } = asking
    const isCompact =
      startsAt === null &&
      (permit.isCompact || (now - asking.openedAt >= ASK_FULL_MS && !this.ports.isHovered()))

    if (isCompact === permit.isCompact && startsAt === permit.startsAt) return

    if (isCompact !== permit.isCompact) asking.placedAt = now
    if (permit.isCompact && !isCompact) asking.openedAt = now

    asking.permit = { ...permit, startsAt, isCompact }
    this.changed()
  }

  private watch(asking: Asking): void {
    void this.ports
      .isWatching()
      .catch((error: unknown) => {
        console.warn('[computer] не узнать, идёт ли видео или звонок', error)

        return false
      })
      .then((isWatching) => {
        asking.isWatching = isWatching
      })
  }
}
