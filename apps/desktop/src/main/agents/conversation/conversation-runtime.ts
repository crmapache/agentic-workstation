import type {
  Conversation,
  RequestResponse,
  ConversationError,
  ConversationUsage,
  ConversationOptions,
} from '@shared/conversation'
import { isWorking } from '@shared/conversation'
import type {
  NoticeCode,
  StopReason,
  ClosedReason,
  ConversationFeed,
} from '@shared/conversation-feed'

import { awaitsBackground } from '../feed/background-work'
import { syncWork } from '../feed/work-clock'
import type {
  AgentFeed,
  AgentHost,
  AgentShells,
  HeldRequest,
  AgentSession,
  ConnectorsHandle,
} from './agent-parts'
import type { Outgoing } from './outbox'
import { ConversationOutbox } from './outbox'
import { matchesRequest } from './request-match'
import { SessionOpening } from './session-opening'
import { SessionRecycle } from './session-recycle'
import { TurnWaits } from './turn-waits'

/** Чем кончился ход: остановкой, ошибкой и с какими цифрами контекста. */
export type TurnEnd = { interrupted: boolean; isError: boolean; usage: ConversationUsage }

/** Почему сессия кончилась: в ленту строкой, ход закрывается. null - кончилась тихо (сон). */
export type SessionExit = { code: NoticeCode; detail: string } | null

/**
 * Один разговор: его вкладка, лента и сессия CLI провайдера (ADR 0083). Сессия поднимается
 * на первое сообщение и гасится после простоя; вопросы CLI (разрешение, выбор, план) ждут
 * ответа человека без таймеров - CLI ждёт столько же. Отправки и очередь - в outbox.ts.
 * Что делает сессия и как она говорит со своим CLI, ядро не знает - это драйвер.
 */
export class ConversationRuntime {
  readonly feed: AgentFeed
  /** Аккаунт, на котором поднята сессия: её расход эта сессия и знает. */
  accountId = ''
  /** Откат в пути: сессию не перезапускать, пока CLI не ответил. */
  rewinding = false
  /** Отправки и очередь: правки очереди из поля (вынуть, переставить) идут прямо сюда. */
  readonly outbox: ConversationOutbox
  /** Команды «!»; их вывод уезжает модели с ближайшим сообщением. */
  readonly shells: AgentShells
  // Сессия, вопросы, ход и коннекторы меняются только операциями ниже: драйверы их читают, а
  // правило (что освобождает разговор, когда отпускать очередь) живёт здесь одно (ADR 0083).
  private current: AgentSession | null = null
  private questions: HeldRequest[] = []
  private active = false
  private links: ConnectorsHandle | null = null
  /**
   * Перезапуск и сон сессии: когда гасить её, не закрывая разговор. Вопрос сессии мимо хода (/btw)
   * держит её здесь же (holdForErrand).
   */
  readonly recycle = new SessionRecycle(this, () => this.letGo())
  /** Подъём сессии: одна на разговор, сколько бы её ни просили разом. */
  readonly opener = new SessionOpening(this, this.recycle, (session, accountId) => {
    this.accountId = accountId
    this.current = session
    this.update({ error: null })
  })
  /** Кто ждёт конца хода (откат после остановки). */
  private readonly waits = new TurnWaits()
  private disposed = false

  constructor(
    public meta: Conversation,
    readonly host: AgentHost,
  ) {
    const parts = host.driver.attach(this)

    this.feed = parts.feed
    this.shells = parts.shells
    this.outbox = new ConversationOutbox(this)
  }

  /** Живая сессия CLI разговора или null (не поднята, спит, кончилась). */
  get session(): AgentSession | null {
    return this.current
  }

  /** Вопросы CLI, которые ждут человека, - по порядку прихода. */
  get held(): readonly HeldRequest[] {
    return this.questions
  }

  /** Идёт ход основного разговора (не только фоновые вопросы субагентов). */
  get turnActive(): boolean {
    return this.active
  }

  /**
   * Коннекторы последней сессии. Сессия кончается раньше разговора (сон, перезапуск), а
   * закрытие вкладки должно сказать коннекторам, что разговора больше нет (end).
   */
  get connectors(): ConnectorsHandle | null {
    return this.links
  }

  /** Нет хода и вопросов к человеку: можно начинать новый ход. */
  get isFree(): boolean {
    return !this.active && this.questions.length === 0
  }

  get isDisposed(): boolean {
    return this.disposed
  }

  async getFeed(): Promise<ConversationFeed> {
    await this.loadFeed()

    return this.feed.snapshot()
  }

  /** Прошлые ходы - из журнала провайдера (у Claude - транскрипт, у нерождённого форка - источника). */
  loadFeed(): Promise<void> {
    return this.feed.ensureLoaded()
  }

  /** Сообщение человека. Отправки идут строго по одной, в порядке нажатия. */
  send(message: Outgoing): Promise<void> {
    return this.outbox.send(message)
  }

  /** Отложить сообщение до конца хода; before - перед каким соседом встать. */
  enqueue(message: Outgoing, before: string | null = null): Promise<void> {
    return this.outbox.enqueue(message, before)
  }

  removeQueued(queuedId: string): void {
    this.outbox.remove(queuedId)
  }

  /** Команда «!» в папке проекта: выполняет панель, модель увидит её со следующим сообщением. */
  runShell(command: string): Promise<void> {
    return this.shells.run(command, this.meta.projectPath, this.host.harness.env)
  }

  stopShell(runId: string): void {
    this.shells.stop(runId)
  }

  /** Откат: очередь, стоявшая в момент нажатия, написана про отрезанное и уходит с ним. */
  dropQueued(queuedIds: readonly string[]): void {
    this.outbox.removeAll(queuedIds)
  }

  sendQueued(queuedId: string): Promise<void> {
    return this.outbox.sendQueued(queuedId)
  }

  /**
   * Остановить ход - человек или панель ради переезда на аккаунт (подпись итога). Ход
   * кончится словами CLI; вопросы, которые ждали, снимаются. Хода нет - снимаются только
   * вопросы, которые панель держит сама после хода (план Codex), и очередь ждёт человека;
   * вопрос фонового субагента CLI остаётся ждать ответа.
   */
  interrupt(reason: StopReason = 'you'): void {
    const session = this.current

    if (!session?.isAlive) return
    if (!this.active) return this.dropOwnQuestions(session)

    for (const held of this.questions) session.dismiss(held)

    this.questions = []

    this.feed.builder.noteStopped(reason)
    this.update({ stopRequestedAt: Date.now() })
    this.syncStatus()
    session.interrupt().catch((error: unknown) => {
      console.warn('[agents] остановка хода не принята:', error)
    })
  }

  private dropOwnQuestions(session: AgentSession): void {
    const own = this.questions.filter((held) => held.ownAfterTurn)

    if (own.length === 0) return

    for (const held of own) session.dismiss(held)

    this.questions = this.questions.filter((held) => !held.ownAfterTurn)
    this.syncStatus()
    void this.outbox.afterTurn(false)
  }

  /** CLI не ответил на остановку - погасить сессию. */
  forceStop(): void {
    this.current?.kill()
  }

  /** Ответ человека на вопрос. Ответ не того вида, что вопрос, - ошибка, а не догадка. */
  respond(requestId: string, response: RequestResponse): void {
    const index = this.questions.findIndex((held) => held.pending.requestId === requestId)
    const held = this.questions[index]

    if (!held || !this.current) return
    if (!matchesRequest(held, response)) throw new Error('Ответ не подходит к вопросу')

    this.questions.splice(index, 1)
    this.current.answer(held, response)
    this.syncStatus()
    // Последний вопрос фонового субагента снят после хода - очередь может идти.
    this.applyPendingRestart()
    void this.outbox.drain()
  }

  /** Человек ответил в чат, пока ход стоял на вопросе: вопрос снимается сообщением. */
  answerInChat(held: HeldRequest, message: Outgoing): void {
    const session = this.current

    if (!session) return

    this.questions = this.questions.filter((entry) => entry !== held)
    session.answerInChat(held, message)
    this.syncStatus()
  }

  /** Модель, усилие, режим. Живой сессии - без перезапуска, словами её CLI. */
  setOptions(options: ConversationOptions): void {
    this.host.driver.setOptions(this, options)
  }

  /** Причина, по которой разговор стоял, снята: убрать её и отправить то, что ждало. */
  resolveError(error: ConversationError): Promise<void> {
    if (this.meta.error !== error) return Promise.resolve()

    this.update({ error: null })

    return this.outbox.release()
  }

  /** Сессия гасится (человек нажал «погасить») - дождаться, пока она закроется. */
  async settleStopping(): Promise<void> {
    if (this.current?.isStopping) await this.current.stop()
  }

  /**
   * IDE уходит, а разговор работает (ADR 0165): работа оборвана, вернувшейся вкладке - предложить
   * продолжить. Отметка ставится до того, как гаснет сессия: что бы ни сделал её уход с
   * полями хода, на диск уйдёт «оборвано».
   */
  noteCutShort(): void {
    if (isWorking(this.meta)) this.update({ cutShort: 'due' })
  }

  /** Окно положило в поле чип «продолжить»: второй раз не предлагать (ADR 0165). */
  noteContinueOffered(): void {
    if (this.meta.cutShort === 'due') this.update({ cutShort: 'offered' })
  }

  /**
   * Закрыть вкладку: сессия гасится, начатый подъём не доведётся. Коннекторы узнают, что
   * разговора больше нет: его вкладки браузера закрываются сразу, а не ждут новую сессию.
   * ideQuits - гаснет вся IDE, а разговор вернётся с ней: вкладка Chrome, которую агент оставил
   * человеку, ждёт дальше (ADR 0273), прочие закроет сам коннектор.
   */
  dispose({ ideQuits = false } = {}): Promise<void> {
    this.disposed = true
    this.shells.stopAll()
    this.recycle.clearIdleTimer()
    this.feed.dispose()
    if (!ideQuits) this.links?.end()

    const session = this.current

    this.current = null

    return session ? session.stop() : Promise.resolve()
  }

  /**
   * Поменять поля вкладки и сообщить сервису. Работа встала - коннекторы сразу убирают то, чем
   * показывали её человеку: иначе курсор и рамка агента в Chrome стояли бы на странице до
   * закрытия вкладки разговора, а капсула Computer - минуту.
   */
  update(change: Partial<Conversation>): void {
    const wasWorking = isWorking(this.meta)

    this.meta = { ...this.meta, ...change, updatedAt: Date.now() }
    this.host.onChange()

    if (wasWorking && !isWorking(this.meta)) this.links?.idle()
  }

  /**
   * Статус из двух вещей: ждут ли ответа вопросы и идёт ли основной ход. Новый ход
   * снимает прошлую остановку, ошибку и поломку: точка вкладки говорит о том, что идёт сейчас.
   * Он же продолжает работу, оборванную уходом IDE (ADR 0165), кто бы его ни начал: поле,
   * телефон, очередь, звонок - чип «продолжить» в поле больше не к месту. У погашенного
   * разговора ход не новый: это последние строки сессии, которую IDE гасит, уходя.
   */
  syncStatus(): void {
    const [first] = this.questions
    const status = first ? 'waiting' : this.active ? 'running' : 'idle'
    const { outcome } = this.meta
    const settled = outcome === 'error' || outcome === 'crashed' || outcome === 'interrupted'
    const { builder } = this.feed
    const backgroundWork = awaitsBackground(builder)
    const resumed = this.active && !this.disposed && this.meta.cutShort !== undefined

    this.update({
      pending: first?.pending ?? null,
      pendingCount: this.questions.length,
      status,
      outcome: this.active && settled ? 'done' : outcome,
      ...(resumed && { cutShort: undefined }),
      backgroundWork,
      // Счётчик работы для строки статуса: паузы на вопросах, конец, когда всё встало.
      ...syncWork(builder.work, status, backgroundWork, Date.now()),
    })
  }

  /**
   * Сессия кончилась (процесс вышел). Чужая (заменённая) уже не наша - её выход ничего не
   * трогает. exit - почему, если ход оборвался; null - кончилась тихо.
   */
  sessionEnded(session: AgentSession, exit: SessionExit): void {
    if (session !== this.current) return

    this.current = null
    this.recycle.clearIdleTimer()

    if (exit) this.feed.builder.abortTurn(exit.code, exit.detail)
    else this.feed.builder.abortBackground()

    this.feed.flush()
    this.questions = []
    this.active = false
    this.waits.release()
    // Сессия умерла посреди хода или не поднялась - вкладка говорит об этом красной точкой.
    const crashed = exit !== null && exit.code !== 'interrupted'

    this.update({
      turnStartedAt: null,
      stopRequestedAt: null,
      ...(crashed && { outcome: 'crashed' }),
      ...(exit?.code === 'interrupted' && { outcome: 'interrupted' }),
    })
    this.syncStatus()

    if (crashed) this.host.onCall(this.meta.id, 'error')

    // Ход оборвался вместе с сессией - очередь ждёт человека, как после «стоп».
    if (exit) void this.outbox.afterTurn(false)
  }

  /**
   * Ход кончился словами CLI (у Claude - `result`, у Codex - `turn/completed`): лента
   * дописана, вкладка свободна, цифры контекста и исход. Вопросы фоновых субагентов
   * переживают конец хода: CLI ждёт на них ответа. Очередь и сон драйвер запускает сам
   * (afterTurn) - после того, что ему нужно спросить у ещё живой сессии.
   */
  settleTurn(end: TurnEnd): void {
    const outcome = end.isError ? 'error' : end.interrupted ? 'interrupted' : 'done'

    this.feed.flush()
    this.active = false
    this.waits.release()
    this.update({ turnStartedAt: null, stopRequestedAt: null, usage: end.usage, outcome })
    this.syncStatus()
  }

  /** Наше сообщение начинает ход: вкладка в работе, пока сессия поднимается. */
  beginTurn(): void {
    this.active = true
    this.syncStatus()
  }

  /** Сессия для начатого хода не поднялась: хода не было. Статус обновит тот, кто начинал. */
  abandonTurn(): void {
    this.active = false
    this.waits.release()
  }

  /**
   * Ход начал сам CLI, без нашего сообщения (фоновый агент разбудил, ход после отката): вкладка
   * в работе с этой минуты. Ход уже шёл - ничего. true - ход начат здесь.
   */
  beginOwnTurn(): boolean {
    if (this.active) return false

    this.active = true
    this.update({ turnStartedAt: Date.now(), stopRequestedAt: null })
    this.syncStatus()

    return true
  }

  /**
   * Дождаться, пока хода нет (откат после остановки): true - разговор свободен от хода, false -
   * не освободился за ms. Хода нет - сразу true.
   */
  waitTurnEnd(ms: number): Promise<boolean> {
    return this.waits.idle(() => this.active, ms)
  }

  /**
   * Откат прошёл: ход закрыт, вопросы сняты, лента говорит об откате, очередь на момент нажатия
   * уходит вместе с отрезанным. Ответы на вопросы (по протоколу провайдера) и обрезку ленты
   * драйвер делает до этого.
   */
  closeRewound(queuedAtPress: readonly string[]): void {
    this.questions = []
    this.active = false
    this.waits.release()
    this.feed.builder.addNotice('rewound')
    this.feed.flush()
    this.dropQueued(queuedAtPress)
    this.update({ turnStartedAt: null, stopRequestedAt: null })
    this.syncStatus()
  }

  /** Вопрос CLI к человеку встаёт во вкладку и зовёт его. */
  hold(held: HeldRequest): void {
    this.questions = [...this.questions, held]
    this.syncStatus()
    // Вид вопроса и есть повод позвать: разрешение, выбор, план.
    this.host.onCall(this.meta.id, held.pending.kind)
  }

  /**
   * Вопрос, который встаёт вместе с концом хода (план Codex): своего зова нет - зовёт итог хода,
   * статус обновит settleTurn следом.
   */
  holdWithTurnEnd(held: HeldRequest): void {
    this.questions = [...this.questions, held]
  }

  /**
   * CLI сам снял вопрос (ответили в другом месте, ход кончился, отменён вопрос фонового
   * субагента): карточка уходит, а освободившийся разговор берёт перезапуск, который ждал
   * свободы, и очередь. Вопрос, которого уже нет (снят ответом в чат или откатом), ничего не
   * трогает.
   */
  withdraw(requestId: string): void {
    const kept = this.questions.filter((held) => held.pending.requestId !== requestId)

    if (kept.length === this.questions.length) return

    this.questions = kept
    this.syncStatus()
    this.applyPendingRestart()
    void this.outbox.drain()
  }

  /** Коннекторы сессии, которую поднимает драйвер: их end скажет, что разговора больше нет. */
  attachConnectors(handle: ConnectorsHandle): void {
    this.links = handle
  }

  /** Сессию снимают сон и перезапуск (session-recycle.ts): она гаснет, разговор остаётся. */
  private letGo(): AgentSession | null {
    const session = this.current

    this.current = null

    return session
  }

  /**
   * Ход кончился. Чистый - очередь идёт дальше; остановленный или с ошибкой - очередь
   * ждёт человека: слать дальше в ошибку или после «стоп» незачем. И отсчёт до сна
   * сессии: новый ход его снимет.
   */
  afterTurn(isClean: boolean): void {
    this.applyPendingRestart()
    void this.outbox.afterTurn(isClean)
    this.scheduleSleep()
  }

  /** Лента прочитана, сессия поднята - или null и причина во вкладке (session-opening.ts). */
  prepareSession(): Promise<AgentSession | null> {
    return this.opener.prepare()
  }

  /**
   * Конфиг MCP или аккаунт поменялся, а CLI читает их только на старте: сессия гасится,
   * как только свободна, и поднимется заново, продолжив разговор (session-recycle.ts).
   */
  restartSession(): void {
    this.recycle.restart()
  }

  /** Перезапуск, который ждал свободы: зовут везде, где разговор освобождается, и перед ходом. */
  applyPendingRestart(): void {
    this.recycle.applyPending()
  }

  /** Погасить сессию сейчас, не дожидаясь фона (переезд на другой аккаунт). */
  stopNow(reason: ClosedReason): Promise<void> {
    return this.recycle.stopNow(reason)
  }

  /** Сон сессии после простоя - если ничего не идёт, в том числе в фоне. */
  scheduleSleep(): void {
    this.recycle.scheduleSleep()
  }
}
