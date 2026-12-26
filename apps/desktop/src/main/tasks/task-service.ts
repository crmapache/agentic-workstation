import { randomUUID } from 'node:crypto'

import type { GoalLife } from '@shared/goals'
import type { InboxProgressState } from '@shared/inbox'
import type { StepLogPage } from '@shared/scenario-view'
import { afterDue, inNewZone } from '@shared/task-clock'
import type {
  Task,
  TaskRun,
  TaskDraft,
  TaskSaved,
  TasksState,
  TaskOutcome,
  TaskStarted,
} from '@shared/tasks'

import { StepLogs } from '../scenarios/step-logs'
import { settledTimeZone } from '../time-zone/settled-zone'
import { setHiddenConversations } from '../agents/history/hidden-conversations'
import type { CardAsk } from '../scenarios/engine/run-mail'
import type { TaskBook } from './task-book'
import { RESUME_NOTE } from './task-briefing'
import { TaskDesk } from './task-desk'
import type { TaskAnswer, TaskDeskHost } from './task-desk'
import { withSkip } from './task-due'
import { TaskGoals } from './task-goals'
import type { GoalParts } from './task-goals'
import { TaskHiddenBooks } from './task-hidden'
import { TaskLaunch } from './task-launch'
import type { RunWords, CheckParts } from './task-launch'
import { summaryOf, draftToTask } from './task-parse'

/** Что задания говорят уведомлениям: вопрос прогона, вопрос снят, прогон кончился. */
export type TaskInboxPort = {
  asked: (run: TaskRun, ask: CardAsk) => void
  withdrawn: (run: TaskRun, requestId: string) => void
  finished: (run: TaskRun, task: Task | undefined) => void
  /** Поручение встало без решения и ждёт слова человека (ADR 0080). */
  goalWaits: (run: TaskRun) => void
  /** Проверка перед запуском упала (одно уведомление на ошибку) и снова работает (ADR 0241). */
  checkFailed: (task: Task, detail: string) => void
  checkRecovered: (task: Task) => void
  /** Задание дошло до потолка трат за день (ADR 0244). */
  budgetReached: (task: Task) => void
  /** Ход запуска, начатого кнопкой run уведомления (ADR 0243). */
  progress: (itemId: string, state: InboxProgressState, runId: string) => void
}

export type TaskServiceOptions = {
  dataDir: string
  host: TaskDeskHost
  /** Папка - проект, который IDE знает (открытый, недавний, дом): окну не верим. */
  folderKnown: (path: string) => boolean
  /** Разговор прогона - вкладкой панели его провайдера: проект открывается, вкладка выбирается. */
  openChat: (run: Pick<TaskRun, 'projectPath' | 'sessionId' | 'provider'>) => Promise<boolean>
  /**
   * Разговор прогона уже открыт вкладкой панели - слова идут туда сообщением, а не вторым
   * процессом на тот же разговор. false - вкладки нет.
   */
  sendToChat: (run: Pick<TaskRun, 'sessionId' | 'provider'>, text: string) => Promise<boolean>
  onState: (state: TasksState) => void
  /** Прогон кончился - статистике (сессия IDE, не человек). */
  onRunFinished: (run: TaskRun) => void
  /** Поручения (ADR 0080): книга жизней, вызов коннектора без модели, дешёвая модель. */
  goals: GoalParts
  /** Проверки перед запуском (ADR 0241): окружение оболочки и браузер на время проверки. */
  checks: CheckParts
}

/**
 * Задания по расписанию (ADR 0069): книга заданий и прогонов, часы, идущие прогоны и связь с
 * уведомлениями. Часы тикают у всех заданий IDE, а не только у открытых проектов: «первого
 * числа в девять» не ждёт, пока человек откроет вкладку.
 */
export class TaskService {
  /** Ставят уведомления, когда поднимутся (они строятся после заданий). */
  inbox: TaskInboxPort | null = null
  /** Поручения «до результата» (ADR 0080): сон, сторожа, пробуждение. */
  readonly goals: TaskGoals
  private readonly desk: TaskDesk
  private readonly launch: TaskLaunch
  private readonly hidden: TaskHiddenBooks
  private readonly logs = new StepLogs()
  private ticking = false

  constructor(
    private readonly book: TaskBook,
    private readonly options: TaskServiceOptions,
  ) {
    this.goals = new TaskGoals(
      {
        book,
        desk: () => this.desk,
        changed: (run) => this.runChanged(run),
        finished: (run) => this.finished(run),
        askPerson: (run) => this.inbox?.goalWaits(run),
        view: () => this.view(),
        sendState: () => this.sendState(),
      },
      options.goals,
    )
    this.hidden = new TaskHiddenBooks(options.dataDir, () => book.runs)
    this.desk = new TaskDesk(options.host, {
      changed: (run) => this.runChanged(run),
      asked: (run, ask) => this.inbox?.asked(run, ask),
      withdrawn: (run, requestId) => this.inbox?.withdrawn(run, requestId),
      finished: (run) => this.finished(run),
      hide: (projectPath, sessionId) => void this.hidden.of(projectPath).note(sessionId),
      goal: this.goals.hooks,
    })
    this.launch = new TaskLaunch({
      book,
      desk: this.desk,
      goals: this.goals,
      dataDir: options.dataDir,
      checks: options.checks,
      inbox: () => this.inbox,
      view: () => this.view(),
      sendState: () => this.sendState(),
      tell: (runId, text) => this.tell(runId, text),
    })
    setHiddenConversations('tasks', (path) => this.hidden.of(path).all())
  }

  view(): TasksState {
    return {
      tasks: this.book.tasks,
      runs: this.book.runs.map(summaryOf),
      goals: this.goals.desk.summaries(),
      checking: this.launch.checks.ids(),
      queued: this.launch.starts.queued(),
    }
  }

  /** Жизнь поручения целиком (ADR 0080); у прогона по расписанию - null. */
  goal(runId: string): GoalLife | null {
    return this.goals.desk.life(runId)
  }

  /**
   * После перезапуска IDE: решения поручений посреди хода применяются, оборванное - продолжается,
   * очередь запусков из книги уходит своим чередом (ADR 0243).
   */
  restoreGoals(): void {
    this.goals.desk.restore()
    this.launch.resumeQueued()
    this.sendState()
  }

  run(runId: string): TaskRun | null {
    return this.book.run(runId) ?? null
  }

  task(taskId: string): Task | undefined {
    return this.book.task(taskId)
  }

  /** Прогон по разговору CLI - чей вызов пришёл в шлюз коннекторов. */
  runBySession(sessionId: string): TaskRun | null {
    return (
      this.desk.bySession(sessionId) ??
      this.book.runs.find((run) => run.sessionId === sessionId) ??
      null
    )
  }

  async save(draft: TaskDraft): Promise<TaskSaved> {
    const previous = draft.id ? this.book.task(draft.id) : undefined

    if (draft.id && !previous) return { ok: false, code: 'taskGone' }
    // Вид живого поручения не меняется: его жизнь спит и проснётся поручением.
    if (previous && previous.kind !== draft.kind && this.goals.openOf(previous.id)) {
      return { ok: false, code: 'runBusy' }
    }
    // Разговор идущего прогона и спящего поручения лежит в папке прежнего проекта: переносу
    // дождаться их конца (ADR 0081). Кончившиеся прогоны остаются там, где шли.
    if (
      previous &&
      previous.projectPath !== draft.projectPath &&
      (this.desk.busyTask(previous.id) || this.goals.openOf(previous.id))
    ) {
      return { ok: false, code: 'moveBusy' }
    }

    const checked = draftToTask(draft, previous ?? null, this.options.folderKnown, Date.now())

    if (typeof checked === 'string') return { ok: false, code: checked }

    const task = previous ? checked : { ...checked, id: randomUUID() }

    if (!(await this.book.putTask(task))) return { ok: false, code: 'notWritten' }

    // Другая проверка - идущая прежняя гаснет, другой браузер - её вкладки закрываются (ADR 0241).
    if (previous && JSON.stringify(previous.check) !== JSON.stringify(task.check)) {
      this.launch.checks.cancel(task.id)
    }
    if (previous && JSON.stringify(previous.check.browser) !== JSON.stringify(task.check.browser)) {
      void this.launch.checks.forgetBrowser(task.id)
    }

    this.sendState()

    return { ok: true, state: this.view(), taskId: task.id }
  }

  async remove(taskId: string): Promise<TaskOutcome> {
    if (!this.book.task(taskId)) return { ok: false, code: 'taskGone' }

    this.desk.drop(taskId)
    this.launch.drop(taskId)

    const sleeping = this.goals.openOf(taskId)

    if (sleeping?.state === 'sleeping') this.goals.stopSleeping(sleeping)

    return this.written(await this.book.removeTask(taskId))
  }

  async setEnabled(taskId: string, enabled: boolean): Promise<TaskOutcome> {
    const task = this.book.task(taskId)

    if (!task) return { ok: false, code: 'taskGone' }

    // Включённое снова считает срок от сейчас: время, пока оно было выключено, не наверстывается.
    // Пропуск снимается: включённое заново начинает ритм с чистого листа.
    const nextAt = enabled ? afterDue(task, Date.now()) : 0

    return this.written(
      await this.book.putTask({ ...task, enabled, nextAt, skipAt: 0, updatedAt: Date.now() }),
    )
  }

  /**
   * Пропустить ближайший срок или вернуть его. Срок остаётся сроком: часы дойдут до него,
   * запишут пропуск и возьмут следующий, а «вернуть» до этого момента ничего не теряет.
   */
  async skipNext(taskId: string, skip: boolean): Promise<TaskOutcome> {
    const task = this.book.task(taskId)
    const skipped = task ? withSkip(task, skip, Date.now()) : 'taskGone'

    if (typeof skipped === 'string') return { ok: false, code: skipped }

    return this.written(await this.book.putTask(skipped))
  }

  /** Запустить сейчас (TaskLaunch.runNow): со словами - без проверки, занято - в очередь. */
  runNow(taskId: string, said?: RunWords): Promise<TaskStarted> {
    return this.launch.runNow(taskId, said)
  }

  stop(runId: string): TaskOutcome {
    const run = this.book.run(runId)

    if (!run) return { ok: false, code: 'runGone' }

    // Спящее поручение: процесса нет - жизнь кончается записью.
    if (run.state === 'sleeping') {
      this.goals.stopSleeping(run)

      return { ok: true, state: this.view() }
    }

    return this.desk.stop(runId) ? { ok: true, state: this.view() } : { ok: false, code: 'runIdle' }
  }

  /** Разбудить спящее поручение сейчас. */
  wake(runId: string): Promise<TaskOutcome> {
    const run = this.book.run(runId)

    return run ? this.goals.wake(run) : Promise.resolve({ ok: false, code: 'runGone' })
  }

  /** Свои слова прогону - идущему или продолжением законченного. */
  async tell(runId: string, text: string): Promise<TaskOutcome> {
    const run = this.book.run(runId)

    if (!run) return { ok: false, code: 'runGone' }
    if (!text.trim()) return { ok: true, state: this.view() }

    // Поручение: спящее будится словом, кончившееся - продолжает жизнь (ADR 0080).
    if (this.book.task(run.taskId)?.kind === 'goal') {
      const woke = await this.goals.tell(run, text)

      if (woke) return woke
    }

    // Прогон открыли чатом - он теперь разговор панели: второй процесс писал бы в него наперегонки.
    if (!this.desk.isLive(runId) && run.sessionId && (await this.options.sendToChat(run, text))) {
      return { ok: true, state: this.view() }
    }

    const told = await this.desk.tell(run, this.book.task(run.taskId), text)

    return typeof told === 'string' ? { ok: false, code: told } : { ok: true, state: this.view() }
  }

  /** Продолжить прогон, который оборвала закрытая IDE. */
  resume(runId: string): Promise<TaskOutcome> {
    return this.tell(runId, RESUME_NOTE)
  }

  /** Тот же запуск заново - новым прогоном задания, без проверки. */
  again(runId: string): Promise<TaskOutcome> {
    return this.launch.again(runId)
  }

  answer(runId: string, requestId: string, answer: TaskAnswer): boolean {
    return this.desk.answer(runId, requestId, answer)
  }

  ask(runId: string, requestId: string): CardAsk | undefined {
    return this.desk.ask(runId, requestId)
  }

  /** Прогон сам прислал уведомление: отчёт о конце его не повторит. */
  noteNotified(runId: string): void {
    if (this.desk.note(runId, { notified: true })) return

    const run = this.book.run(runId)

    if (run && !run.notified) this.runChanged({ ...run, notified: true })
  }

  /** Журнал прогона; chapter - глава поручения с нуля (null - текущая). */
  async log(runId: string, earlier: boolean, chapter: number | null = null): Promise<StepLogPage> {
    const run = this.book.run(runId)
    const past = chapter === null ? undefined : this.goals.desk.life(runId)?.chapters[chapter]
    const sessionId = past ?? run?.sessionId

    if (!run || !sessionId) return { found: false, feed: null }

    // Идущий прогон читают заново: его транскрипт растёт.
    if (this.desk.isLive(runId) && !past) this.logs.forget(sessionId)

    return this.logs.page(
      this.options.host.provider(run.provider)?.stepFeed ?? null,
      run.projectPath,
      sessionId,
      earlier,
    )
  }

  /** Разговор прогона - обычной вкладкой панели; идущий не отдаётся: CLI на нём уже есть. */
  async openChat(runId: string): Promise<TaskOutcome> {
    const run = this.book.run(runId)

    if (!run?.sessionId) return { ok: false, code: 'runGone' }
    // Спящее поручение проснётся само своим процессом - вкладка на том же разговоре мешала бы ему.
    if (this.desk.isLive(runId) || run.state === 'sleeping') return { ok: false, code: 'runBusy' }

    await this.hidden.of(run.projectPath).release(run.sessionId)

    return (await this.options.openChat(run))
      ? { ok: true, state: this.view() }
      : { ok: false, code: 'noTranscript' }
  }

  /**
   * Удар часов: пришедшие сроки поднимают прогоны, давно пропущенные - наверстываются одним
   * прогоном или отмечаются. Срок заданию ставится до подъёма: второй удар, пока идёт подъём,
   * его уже не видит.
   */
  async tick(): Promise<void> {
    const now = Date.now()

    // До проверки занятости: долгий подъём прогона иначе выглядел бы для потолков сном компьютера.
    this.desk.checkCeilings(now)

    if (this.ticking) return

    this.ticking = true

    try {
      await this.followZone(now)
      await this.launch.due(now)

      this.goals.patrol.tick(now)
      this.sendState()
    } finally {
      this.ticking = false
    }
  }

  /**
   * Компьютер в другом поясе, чем при расчёте сроков, - на ходу или пока IDE была закрыта: сроки
   * пересчитываются до того, как их проверят (ADR 0293). Книга без пояса старше этого правила: сроки
   * в ней верны, пояс только отмечается.
   */
  private async followZone(now: number): Promise<void> {
    const zone = settledTimeZone()

    if (this.book.zone === zone) return

    const { tasks } = this.book

    await this.book.putZone(zone, this.book.zone ? tasks.map((one) => inNewZone(one, now)) : tasks)
  }

  /** Выход из IDE: сторожа и процессы гаснут, записи книг дописываются до конца. */
  async shutdown(): Promise<void> {
    this.goals.patrol.shutdown()
    this.launch.checks.stopAll()
    this.desk.shutdown()
    setHiddenConversations('tasks', null)
    await Promise.all([this.book.settled(), this.options.goals.book.settled()])
  }

  private finished(run: TaskRun) {
    this.runChanged(run)
    this.options.onRunFinished(run)
    this.inbox?.finished(run, this.book.task(run.taskId))
    this.launch.finished(run)
  }

  private runChanged(run: TaskRun) {
    this.launch.noteCost(run, this.book.run(run.id)?.costUsd ?? 0)
    void this.book.putRun(run)
    this.sendState()
  }

  private written(ok: boolean): TaskOutcome {
    this.sendState()

    return ok ? { ok: true, state: this.view() } : { ok: false, code: 'notWritten' }
  }

  private sendState() {
    this.options.onState(this.view())
  }
}
