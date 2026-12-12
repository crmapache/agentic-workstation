import type { Conversation, PendingRequest } from '@shared/conversation'
import type { FeedItem, FeedPatch, VoiceNoticeCode } from '@shared/conversation-feed'
import type { VoiceScreen, VoiceLanguage, VoiceOutgoing } from '@shared/voice'

import type { CallMouth } from './call-mouth'
import type { Utterance } from './utterances'
import { phrasesOf } from './voice-phrases'
import { isStopOnly, hasStopWord } from './voice-words'

/** Чем занят агент: свободен, думает (или пишет ответ), выполняет инструмент. */
export type AgentWork = { state: 'idle' | 'thinking' | 'working'; tool: string | null }

/** Разговор звонка - теми же публичными действиями, что у телефона (ConversationsPort). */
export type CallAgent = {
  send: (text: string, voice: VoiceOutgoing) => Promise<unknown>
  interrupt: () => unknown
  /** Отметка звонка в ленте: начался, кончился, что человек услышал из перебитого ответа. */
  notice: (code: VoiceNoticeCode, detail: string) => void
}

export type CallBrainOptions = {
  agent: CallAgent
  /** Рот звонка: на паузе и пока говорит человек он сам держит ответы (ADR 0150, 0187). */
  mouth: () => Pick<CallMouth, 'answer' | 'say' | 'isSpeaking' | 'holds' | 'cut'>
  /** Язык ответа сейчас: последней реплики или выбранный. */
  language: () => VoiceLanguage
  onWork: (work: AgentWork) => void
  now: () => number
  /**
   * Экран в звонке сейчас (ADR 0140): может показывать или показ идёт - реплики уходят с этой
   * пометкой; null или нет - звонок только голосом.
   */
  screen?: (() => VoiceScreen | null) | undefined
  /**
   * Сколько пометок человек нарисовал с прошлой реплики (ADR 0135); забирает их - следующей
   * реплике они уже не новость.
   */
  drawn?: (() => number) | undefined
}

/** Что звонок скажет о вопросе к человеку; нечего - null. */
const announce = (pending: PendingRequest, language: VoiceLanguage): string => {
  const phrases = phrasesOf(language)

  switch (pending.kind) {
    case 'permission':
      return phrases.permission(pending.description || pending.toolName)
    case 'question':
      return phrases.question(pending.questions[0]?.question ?? '')
    case 'plan':
      return phrases.plan
  }
}

/**
 * Столько после реплики, начавшей ход, следующая ещё может быть её продолжением (ADR 0187): пауза
 * посреди мысли, а не замечание через минуту молчаливой работы агента - то уходит ему посреди хода.
 */
export const CONTINUE_MS = 10_000

/** Как реплика уходит агенту (ADR 0187): остановить его ход и продолжает ли она прошлую. */
export type UtteranceWay = { interrupt?: boolean; continues?: boolean }

/**
 * Мозг звонка: реплики - в разговор, ответ разговора - во рту. Реплика, пока агент пишет ответ
 * или говорит, останавливает его и уходит после конца хода (spec, «Новая реплика во время
 * работы агента»); так же - сказанная поверх его ответа или до его первого слова (ADR 0187, как
 * решает CallFloor); посреди молчаливого инструмента - уходит сразу, модель прочтёт её на
 * следующем шаге; «стоп» и «отмена» останавливают работу сразу. Вопрос агента к человеку звонок
 * произносит.
 */
export class CallBrain {
  private readonly known = new Set<string>()
  private status: Conversation['status'] = 'idle'
  private pendingId: string | null = null
  private tool: string | null = null
  private writing = false
  private waiting: Utterance[] = []
  /** Ждущая реплика продолжает прошлую: человек договорил мысль до ответа агента (ADR 0187). */
  private continuing = false
  /**
   * Когда ушла реплика, начавшая ход модели, а её ответа ещё не прозвучало (ADR 0187); null - нет
   * такой. Реплика посреди хода (модель прочтёт её на следующем шаге) - не в счёт.
   */
  private owedSince: number | null = null
  private heard: string | null = null
  /** Кто ждёт, пока лента покажет идущий инструмент (toolStarted). */
  private toolWaiters: (() => void)[] = []
  /** Сколько реплик сейчас в пути к разговору. */
  private sending = 0

  constructor(private readonly options: CallBrainOptions) {}

  /** Агент говорит, держит недосказанное, пишет или работает: поддакивание тогда не реплика. */
  get isBusy(): boolean {
    const mouth = this.options.mouth()

    return this.status !== 'idle' || mouth.isSpeaking || mouth.holds
  }

  /**
   * Реплика ушла, модель работает над ней, а её ответа ещё не прозвучало (ADR 0187): заговоривший
   * снова человек договаривает ту же мысль.
   */
  get awaitsReply(): boolean {
    const since = this.owedSince

    return since !== null && this.status === 'running' && this.options.now() - since <= CONTINUE_MS
  }

  /** Зазвучал ответ модели: следующая реплика - уже новая, а не продолжение. */
  replied(): void {
    this.owedSince = null
  }

  /**
   * Реплика человека ещё не дошла до агента: в пути или ждёт конца его хода. Звонок тогда не
   * тих - агент вот-вот ответит (ADR 0151).
   */
  get owesReply(): boolean {
    return this.sending > 0 || this.waiting.length > 0
  }

  /** Что было в ленте до звонка - не озвучивается. */
  seed(items: readonly FeedItem[]): void {
    for (const item of items) this.known.add(item.id)
  }

  feed(patch: FeedPatch): void {
    for (const item of patch.upserts) {
      if (item.parentToolUseId !== null || this.known.has(item.id)) continue

      if (item.kind === 'assistant') {
        this.writing = item.streaming
        this.speak(item.id, item.text, item.streaming)
      } else if (item.kind === 'tool') {
        this.tool = item.status === 'running' ? item.name : null
      }
    }

    if (this.tool) this.wakeToolWaiters()
    this.report()
  }

  /**
   * Лента показала идущий инструмент - значит, текст модели перед ним уже дошёл до рта (ADR 0134):
   * вызов инструмента приходит в IDE своим путём (шлюз коннекторов) и может обогнать ленту. Ждать
   * не дольше limitMs: у провайдера, который показывает вызов только законченным, ждать нечего.
   */
  toolStarted(limitMs: number, timer: (run: () => void, ms: number) => () => void): Promise<void> {
    if (this.tool) return Promise.resolve()

    return new Promise((resolve) => {
      let cancel = (): void => undefined
      const done = () => {
        cancel()
        this.toolWaiters = this.toolWaiters.filter((waiter) => waiter !== done)
        resolve()
      }

      this.toolWaiters.push(done)
      cancel = timer(done, limitMs)
    })
  }

  state(conversation: Conversation): void {
    // Ход кончился, а ответа не прозвучало (модель ответила кодом): продолжать нечего.
    if (this.status === 'running' && conversation.status === 'idle') this.owedSince = null

    this.status = conversation.status

    const { pending } = conversation

    if (pending && pending.requestId !== this.pendingId) {
      this.speak(`pending:${pending.requestId}`, announce(pending, this.options.language()), false)
    }

    this.pendingId = pending?.requestId ?? null

    if (this.status === 'idle') {
      this.tool = null
      this.writing = false
      this.sendWaiting()
    }

    this.report()
  }

  utterance(utterance: Utterance, way: UtteranceWay = {}): void {
    const running = this.status === 'running'
    const stops = hasStopWord(utterance.text)

    // «Стоп» глушит и ответ, у которого звука ещё нет: иначе он дозвучал бы после остановки.
    if (stops) this.options.mouth().cut()

    const overAgent = stops || way.interrupt || this.writing || this.options.mouth().isSpeaking

    if (running && overAgent) {
      this.interrupt()
      if (!isStopOnly(utterance.text)) {
        this.waiting.push(utterance)
        this.continuing ||= way.continues === true
      }

      return
    }

    if (isStopOnly(utterance.text) && this.status === 'idle') return

    void this.send([utterance], way.continues === true)
  }

  /**
   * Человек сказал «стоп» посреди реплики: замолчать и остановить работу сразу. Сама реплика
   * придёт после паузы (UtteranceDesk) и уйдёт в чат обычным путём.
   */
  halt(): void {
    this.options.mouth().cut()
    if (this.status === 'running') this.interrupt()
  }

  /** Ответ оборван: что человек успел услышать - модели со следующей репликой. */
  cut(spoken: string): void {
    this.heard = spoken
    if (spoken.trim()) this.options.agent.notice('voice-heard', spoken.trim())
  }

  /** Звонок кончается: реплики, ждавшие конца хода, уходят в очередь разговора. */
  flush(): void {
    this.sendWaiting()
  }

  /** Остановить ход агента; разговора уже нет - не беда, звонок своё доделает. */
  interrupt(): void {
    try {
      this.options.agent.interrupt()
    } catch (error) {
      console.warn('Voice: the conversation could not be stopped', error)
    }
  }

  private speak(id: string, text: string, streaming: boolean): void {
    this.options.mouth().answer(id, text, streaming, this.options.language())
  }

  private wakeToolWaiters(): void {
    const waiters = this.toolWaiters

    this.toolWaiters = []

    for (const waiter of waiters) waiter()
  }

  private sendWaiting(): void {
    if (this.waiting.length === 0) return

    const { waiting, continuing } = this

    this.waiting = []
    this.continuing = false
    void this.send(waiting, continuing)
  }

  private async send(utterances: Utterance[], continues: boolean): Promise<void> {
    const last = utterances.at(-1)

    if (!last) return

    const text = utterances.map((utterance) => utterance.text).join(' ')
    const heard = this.heard

    this.heard = null
    const screen = this.options.screen?.() ?? null
    // Маркер у человека весь звонок с экраном, а не только в показе (ADR 0153).
    const drawn = screen ? (this.options.drawn?.() ?? 0) : 0
    const voice = {
      lang: last.language,
      heard,
      ...(screen ? { screen } : {}),
      ...(drawn > 0 ? { drawn } : {}),
      ...(continues ? { continues } : {}),
    }

    this.sending += 1
    this.owedSince = this.status === 'running' ? null : this.options.now()
    // Звонок узнаёт сразу: реплика в пути - он не тих (ADR 0151).
    this.report()

    try {
      await this.options.agent.send(text, voice)
    } catch (error) {
      console.warn('Voice: the line did not reach the conversation', error)
    } finally {
      this.sending -= 1
      this.report()
    }
  }

  private report(): void {
    const state = this.status === 'idle' ? 'idle' : this.tool ? 'working' : 'thinking'

    this.options.onWork({ state, tool: state === 'working' ? this.tool : null })
  }
}
