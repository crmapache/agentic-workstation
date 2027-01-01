import { randomUUID } from 'node:crypto'

import { afterDue } from '@shared/task-clock'
import { withSpent, cappedToday } from '@shared/task-spend'
import type {
  Task,
  TaskRun,
  TaskSkip,
  TasksState,
  TaskOutcome,
  TaskStarted,
  TaskTrigger,
} from '@shared/tasks'

import type { TaskBook } from './task-book'
import { runPrompt } from './task-briefing'
import type { WordsFrom } from './task-briefing'
import { TaskChecks } from './task-checks'
import type { CheckBrowserPort } from './task-checks'
import type { TaskDesk } from './task-desk'
import { cameDue } from './task-due'
import type { TaskGoals } from './task-goals'
import { skippedRun } from './task-parse'
import { wish } from './task-queue'
import type { StartWish } from './task-queue'
import type { TaskInboxPort } from './task-service'
import { TaskStarts } from './task-starts'

/**
 * Слова к запуску (ADR 0243): чьи они (человек нажал run в уведомлении или агент позвал run_now) и
 * уведомление, которому сообщать ход запуска. Без слов - запуск с проверкой.
 */
export type RunWords = { text: string; from: WordsFrom; itemId: string }

export const NO_WORDS: RunWords = { text: '', from: 'person', itemId: '' }

/** Проверки перед запуском (ADR 0241): окружение оболочки и браузер на время проверки. */
export type CheckParts = {
  shellEnv: () => Promise<Record<string, string>>
  browser: () => CheckBrowserPort | null
  /** Отпечаток подтверждённого HARNESS.md проекту без личного слоя (ADR 0319); обычному - пусто. */
  harnessEnv: (projectPath: string) => Record<string, string>
}

export type TaskLaunchHost = {
  book: TaskBook
  desk: TaskDesk
  goals: TaskGoals
  dataDir: string
  checks: CheckParts
  inbox: () => TaskInboxPort | null
  view: () => TasksState
  sendState: () => void
  /** Слова поручению (будят спящее) - тем же путём, что «сказать прогону». */
  tell: (runId: string, text: string) => Promise<TaskOutcome>
}

/**
 * Запуски заданий (ADR 0069, 0241, 0243, 0244): сроки часов, «запустить сейчас» со словами и без,
 * «ещё раз», проверка перед запуском, очередь после идущего прогона и трата дня. Разговоры
 * прогонов (ответы, слова, остановка) - у TaskService.
 */
export class TaskLaunch {
  readonly checks: TaskChecks
  readonly starts: TaskStarts

  constructor(private readonly host: TaskLaunchHost) {
    this.checks = new TaskChecks({
      dataDir: host.dataDir,
      shellEnv: host.checks.shellEnv,
      browser: host.checks.browser,
      harnessEnv: host.checks.harnessEnv,
      notices: () => {
        const inbox = host.inbox()

        return (
          inbox && {
            failed: (task, detail) => inbox.checkFailed(task, detail),
            recovered: (task) => inbox.checkRecovered(task),
          }
        )
      },
      saveState: (taskId, checkState) => this.patchTask(taskId, { checkState }),
      current: (taskId) => host.book.task(taskId),
      changed: () => host.sendState(),
    })
    this.starts = new TaskStarts({
      desk: host.desk,
      checks: this.checks,
      task: (taskId) => host.book.task(taskId),
      skip: (task, dueAt, skip, detail, trigger) => this.skip(task, dueAt, skip, detail, trigger),
      capped: (task) => this.capped(task),
      progress: (itemId, state, runId) => host.inbox()?.progress(itemId, state, runId),
      queue: {
        load: () => host.book.queue,
        save: (queues) => void host.book.putQueue(queues),
      },
      changed: () => host.sendState(),
    })
  }

  /**
   * Запустить сейчас. Без слов задание по расписанию сначала проверяется (ADR 0241); слова
   * человека (кнопка run уведомления, run_now с текстом) - причина прогона сами, без проверки.
   * Прогон задания уже идёт - этот встаёт в очередь сразу после него (ADR 0243). itemId -
   * уведомление, которому сообщать ход запуска.
   */
  async runNow(taskId: string, said: RunWords = NO_WORDS): Promise<TaskStarted> {
    const task = this.host.book.task(taskId)

    if (!task) return { ok: false, code: 'taskGone' }

    const words = said.text.trim()

    if (task.kind === 'goal') return this.runGoal(task, words, said.from)

    return this.startNow(
      task,
      wish({ trigger: 'manual', check: !words, words, wordsFrom: said.from, itemId: said.itemId }),
    )
  }

  /**
   * Тот же запуск заново - новым прогоном задания, без проверки: человек велел прогнать, а вывод
   * прежней проверки уже не вернуть.
   */
  async again(runId: string): Promise<TaskOutcome> {
    const run = this.host.book.run(runId)
    const task = run && this.host.book.task(run.taskId)

    if (!task) return { ok: false, code: 'runGone' }

    const started =
      task.kind === 'goal'
        ? await this.runGoal(task, '', 'person')
        : await this.startNow(task, wish({ trigger: 'manual' }))

    return started.ok ? { ok: true, state: started.state } : started
  }

  /**
   * Пришедшие сроки: новый срок ставится всем разом до первого ожидания (второй удар, пока идёт
   * подъём, его уже не видит), потом каждый - пропуском или запуском. Запуск решает TaskStarts:
   * потолок дня, проверка (идёт в фоне) и занятость.
   */
  async due(now: number): Promise<void> {
    const came = cameDue(this.host.book.tasks, now)

    for (const { id } of came) {
      const task = this.host.book.task(id)

      if (task) void this.host.book.putTask({ ...task, nextAt: afterDue(task, now), skipAt: 0 })
    }

    for (const { id, verdict, due, skipped } of came) {
      // Задание удалили или выключили, пока поднимался прогон соседнего, - его срок не нужен.
      const task = this.host.book.task(id)

      if (!task?.enabled) continue

      // Пропущенный человеком срок - запись в истории, а не прогон и не наверстывание.
      if (skipped) await this.skip(task, due, 'person')
      else if (verdict === 'missed') await this.skip(task, due, 'missed')
      else {
        const trigger = verdict === 'catchUp' ? 'catchUp' : 'schedule'

        await this.starts.request(task, wish({ trigger, dueAt: due, check: true }))
      }
    }
  }

  /** Прогон кончился: очереди задания - следующий. */
  finished(run: TaskRun): void {
    this.starts.finished(run)
  }

  /**
   * Трата прогона - в сегодняшнюю трату задания (ADR 0244) по мере хода, приростом с прошлой
   * записи: продолжение законченного прогона несёт его прежнюю цену, и прибавлять её всю значило бы
   * считать прошлое дважды. before - цена той же записи в книге до этой перемены.
   */
  noteCost(run: TaskRun, before: number): void {
    const grown = run.costUsd - before
    const task = this.host.book.task(run.taskId)

    if (!task || grown <= 0) return

    void this.host.book.putTask({ ...task, spend: withSpent(task, grown, Date.now()) })
  }

  /** После перезапуска IDE: очередь запусков из книги идёт своим чередом. */
  resumeQueued(): void {
    this.starts.resume()
  }

  /** Задание удалено: очередь уходит, проверка гаснет, её память стирается. */
  drop(taskId: string): void {
    this.starts.drop(taskId)
    void this.checks.forget(taskId)
  }

  private async startNow(task: Task, wanted: StartWish): Promise<TaskStarted> {
    const answer = await this.starts.request(task, wanted)

    if (answer.way === 'skipped') return { ok: false, code: 'runBusy' }
    if (answer.way === 'full') return { ok: false, code: 'queueFull' }

    const runId = answer.way === 'started' ? answer.run.id : ''

    return { ok: true, state: this.host.view(), runId, way: answer.way }
  }

  /**
   * У поручения одна жизнь: идёт или спит - слова ей (будят спящую), без слов - её и показать,
   * вторую не поднимать.
   */
  private async runGoal(task: Task, words: string, from: WordsFrom): Promise<TaskStarted> {
    const open = this.host.goals.openOf(task.id)
    const { view } = this.host

    if (open) {
      const told = words ? await this.host.tell(open.id, runPrompt('', '', words, from)) : null

      return told && !told.ok ? told : { ok: true, state: view(), runId: open.id, way: 'started' }
    }

    const prompt = runPrompt(task.prompt, '', words, from)
    const run = await this.host.desk.start(task, 'manual', 0, prompt)

    if (run && run.state !== 'failed') this.host.goals.desk.begin(run)

    return run
      ? { ok: true, state: view(), runId: run.id, way: 'started' }
      : { ok: false, code: 'runBusy' }
  }

  private async skip(
    task: Task,
    dueAt: number,
    skip: TaskSkip,
    detail = '',
    trigger: TaskTrigger = 'schedule',
  ) {
    const run = skippedRun(task, randomUUID(), dueAt, skip, Date.now(), detail, trigger)

    await this.host.book.putSkip(run)
  }

  /** Потолок дня достигнут: уведомление - одно на день, отметка - в трате задания. */
  private async capped(task: Task) {
    if (task.spend.capped) return

    await this.patchTask(task.id, { spend: cappedToday(task, Date.now()) })
    this.host.inbox()?.budgetReached(task)
  }

  /** Поле задания, которое считает главный процесс, - свежей записью из книги. */
  private async patchTask(taskId: string, patch: Partial<Pick<Task, 'checkState' | 'spend'>>) {
    const task = this.host.book.task(taskId)

    if (task) await this.host.book.putTask({ ...task, ...patch })
    this.host.sendState()
  }
}
