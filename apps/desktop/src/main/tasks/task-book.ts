import type { Task, TaskRun } from '@shared/tasks'
import { isRunLive, isRunOpen } from '@shared/tasks'

import type { JsonFile } from '../storage/json-file'
import { failureKey } from './task-check-parse'
import { runOf, taskOf } from './task-parse'
import { queueOf } from './task-queue'
import type { StartWish } from './task-queue'

/** Сколько прогонов помнить на задание: история, а не архив. */
export const RUNS_PER_TASK = 30

/** Пропусков помнить меньше и отдельно: ежечасный пропуск не должен вытеснять прогоны. */
export const SKIPS_PER_TASK = 10

export type StoredTasks = {
  tasks: Task[]
  runs: TaskRun[]
  /** Запуски, ждущие конца идущего прогона, по заданиям (ADR 0243). */
  queue?: Record<string, StartWish[]>
  /** Пояс, в котором посчитаны сроки заданий (ADR 0293); нет - файл старше. */
  zone?: string
}

/**
 * Новейшие прогоны каждого задания, новые первыми: RUNS_PER_TASK настоящих и SKIPS_PER_TASK
 * пропусков. Идущий прогон и спящее поручение не выбрасываются никогда - их ждут ответ,
 * остановка, уведомление и пробуждение.
 */
export const keepRuns = (runs: readonly TaskRun[]): TaskRun[] => {
  const counted = new Map<string, number>()

  return [...runs]
    .sort((left, right) => right.startedAt - left.startedAt)
    .filter((run) => {
      if (isRunOpen(run.state)) return true

      const skipped = run.state === 'skipped'
      const key = `${run.taskId}:${skipped ? 'skip' : 'run'}`
      const seen = counted.get(key) ?? 0

      counted.set(key, seen + 1)

      return seen < (skipped ? SKIPS_PER_TASK : RUNS_PER_TASK)
    })
}

/**
 * Пропуск в историю: тот же пропуск, что последняя запись задания (та же причина и подробность
 * без чисел, `failureKey`),
 * сворачивается в неё - «нового нет» каждые пять минут остаётся одной строкой с числом (ADR 0241).
 * Свёрнутая запись помнит первый срок началом и последний - концом. null - сворачивать не во что.
 */
export const foldSkip = (runs: readonly TaskRun[], skip: TaskRun): TaskRun | null => {
  const latest = runs
    .filter((run) => run.taskId === skip.taskId)
    .reduce<TaskRun | null>(
      (newest, run) => (!newest || run.startedAt > newest.startedAt ? run : newest),
      null,
    )

  if (
    latest?.state !== 'skipped' ||
    latest.skip !== skip.skip ||
    failureKey(latest.detail) !== failureKey(skip.detail)
  ) {
    return null
  }

  return {
    ...latest,
    taskName: skip.taskName,
    trigger: skip.trigger,
    detail: skip.detail,
    dueAt: skip.dueAt,
    endedAt: skip.endedAt,
    updatedAt: skip.updatedAt,
    folded: latest.folded + 1,
  }
}

/**
 * Прогон, который шёл, когда IDE закрылась: его процесса больше нет. Прогон по расписанию
 * остановлен с причиной - уведомление предложит продолжить разговор. Поручение засыпает: его
 * жизнь продолжит сама IDE (ADR 0080, GoalDesk.restore).
 */
export const settleInterrupted = (run: TaskRun, goal: boolean): TaskRun => {
  if (!isRunLive(run.state)) return run
  if (goal) return { ...run, state: 'sleeping', asking: 0 }

  return {
    ...run,
    state: 'stopped',
    failure: 'ideClosed',
    endedAt: run.updatedAt || run.startedAt,
    asking: 0,
  }
}

/**
 * Задания и их прогоны в памяти и одним файлом в userData (`tasks.json`). Запись - по очереди:
 * быстрые правки подряд не перегоняют друг друга, на диске всегда последнее.
 */
export class TaskBook {
  private writing: Promise<boolean> = Promise.resolve(true)

  private constructor(
    private readonly file: JsonFile<StoredTasks>,
    public tasks: Task[],
    public runs: TaskRun[],
    /** Очередь запусков (ADR 0243): её держит TaskStarts, книга - пишет. */
    public queue: Map<string, StartWish[]> = new Map(),
    /** Пояс, в котором посчитаны сроки; пусто - ещё не отмечен. */
    public zone = '',
  ) {}

  static async load(
    file: JsonFile<StoredTasks>,
  ): Promise<{ book: TaskBook; interrupted: TaskRun[] }> {
    const raw = (await file.read()) as Partial<Record<keyof StoredTasks, unknown>> | null
    const queue = queueOf(raw?.queue)
    const tasks = Array.isArray(raw?.tasks) ? raw.tasks.flatMap((one) => taskOf(one) ?? []) : []
    const stored = Array.isArray(raw?.runs) ? raw.runs.flatMap((one) => runOf(one) ?? []) : []
    const goals = new Set(tasks.filter((task) => task.kind === 'goal').map((task) => task.id))
    const settle = (run: TaskRun) => settleInterrupted(run, goals.has(run.taskId))
    const interrupted = stored
      .filter((run) => isRunLive(run.state) && !goals.has(run.taskId))
      .map(settle)
    const runs = keepRuns(stored.map(settle))
    const known = new Set(tasks.map((task) => task.id))
    const book = new TaskBook(
      file,
      tasks,
      runs,
      new Map([...queue].filter(([taskId]) => known.has(taskId))),
      typeof raw?.zone === 'string' ? raw.zone : '',
    )

    if (stored.some((run) => isRunLive(run.state))) await book.save()

    return { book, interrupted }
  }

  task(id: string): Task | undefined {
    return this.tasks.find((task) => task.id === id)
  }

  run(id: string): TaskRun | undefined {
    return this.runs.find((run) => run.id === id)
  }

  putTask(task: Task): Promise<boolean> {
    const at = this.tasks.findIndex((one) => one.id === task.id)

    this.tasks =
      at < 0 ? [...this.tasks, task] : this.tasks.map((one, i) => (i === at ? task : one))

    return this.save()
  }

  /** Сроки заданий - в новом поясе компьютера; книга помнит, в каком они посчитаны. */
  putZone(zone: string, tasks: readonly Task[]): Promise<boolean> {
    this.zone = zone
    this.tasks = [...tasks]

    return this.save()
  }

  removeTask(id: string): Promise<boolean> {
    this.tasks = this.tasks.filter((task) => task.id !== id)

    return this.save()
  }

  putRun(run: TaskRun): Promise<boolean> {
    this.runs = keepRuns([run, ...this.runs.filter((one) => one.id !== run.id)])

    return this.save()
  }

  /** Пропуск: такой же, как последняя запись задания, - в неё (`foldSkip`), иначе новой записью. */
  putSkip(skip: TaskRun): Promise<boolean> {
    return this.putRun(foldSkip(this.runs, skip) ?? skip)
  }

  /** Очередь запусков поменялась - на диск вместе с заданиями. */
  putQueue(queue: Map<string, StartWish[]>): Promise<boolean> {
    this.queue = new Map(queue)

    return this.save()
  }

  /** Все начатые записи дописаны: выход из IDE ждёт их, иначе последние правки потерялись бы. */
  settled(): Promise<boolean> {
    return this.writing
  }

  /** Записать как есть; false - запись не удалась (состояние в памяти уже новое). */
  save(): Promise<boolean> {
    const snapshot: StoredTasks = {
      tasks: this.tasks,
      runs: this.runs,
      ...(this.queue.size > 0 && { queue: Object.fromEntries(this.queue) }),
      ...(this.zone && { zone: this.zone }),
    }

    this.writing = this.writing.then(() =>
      this.file.write(snapshot).then(
        () => true,
        (error: unknown) => {
          console.warn('[tasks] задания не записались:', error)

          return false
        },
      ),
    )

    return this.writing
  }
}
