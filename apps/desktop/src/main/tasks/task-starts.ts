import type { InboxProgressState } from '@shared/inbox'
import { isOverBudget } from '@shared/task-spend'
import type { Task, TaskRun, TaskSkip, TaskTrigger } from '@shared/tasks'

import { runPrompt } from './task-briefing'
import { sameCheck } from './task-check-parse'
import type { TaskChecks } from './task-checks'
import type { TaskDesk } from './task-desk'
import { sameWish, QUEUE_MAX } from './task-queue'
import type { StartWish } from './task-queue'

/**
 * Запуски заданий по расписанию (ADR 0241, 0243, 0244): срок, кнопка и run_now приходят сюда,
 * а не в TaskDesk напрямую. Здесь решается, идти ли прогону: потолок трат дня, проверка перед
 * запуском без модели, и что делать, если прогон задания уже идёт, - плановый срок
 * пропускается, а слова человека и найденное проверкой встают в очередь и уходят сразу после.
 */

export type StartAnswer =
  | { way: 'started'; run: TaskRun }
  | { way: 'checking' }
  | { way: 'queued' }
  /** Не поднят: потолок дня или прогон уже идёт, а добавить ему нечего (у кнопки - «занято»). */
  | { way: 'skipped' }
  /** Очередь задания полна: слова не встали, человеку - отказ, а не молчаливое «поставлено». */
  | { way: 'full' }

export type TaskStartsHost = {
  desk: TaskDesk
  checks: TaskChecks
  /** Задание из книги сейчас: удалённое за время проверки не поднимается. */
  task: (taskId: string) => Task | undefined
  /** Пропуск - в историю (одинаковые подряд сворачиваются). */
  skip: (
    task: Task,
    dueAt: number,
    skip: TaskSkip,
    detail: string,
    trigger: TaskTrigger,
  ) => Promise<void>
  /** Потолок дня достигнут: одно уведомление на день решает хозяин. */
  capped: (task: Task) => Promise<void>
  /** Ход запуска - уведомлению, чья кнопка его начала. */
  progress: (itemId: string, state: InboxProgressState, runId: string) => void
  /** Очередь из книги заданий и её запись: переживает перезапуск IDE. */
  queue: { load: () => Map<string, StartWish[]>; save: (queues: Map<string, StartWish[]>) => void }
  /** Очередь поменялась - окну. */
  changed: () => void
}

const isUnattended = (wanted: StartWish) =>
  wanted.trigger === 'schedule' || wanted.trigger === 'catchUp'

export class TaskStarts {
  private readonly queues: Map<string, StartWish[]>
  /** Прогоны, чей итог ждёт уведомление с кнопкой run: id прогона → id уведомлений. */
  private readonly following = new Map<string, string[]>()

  constructor(private readonly host: TaskStartsHost) {
    this.queues = host.queue.load()
  }

  /** Идёт, поднимается или проверяется задание: второй запуск ждёт или пропускается. */
  busy(taskId: string): boolean {
    return this.host.desk.busyTask(taskId) || this.host.checks.isChecking(taskId)
  }

  /** Сколько запусков ждёт по заданиям - окну. */
  queued(): Record<string, number> {
    return Object.fromEntries([...this.queues].map(([taskId, list]) => [taskId, list.length]))
  }

  /** После перезапуска IDE: очередь из книги уходит своим чередом - у кого прогона нет, сразу. */
  resume(): void {
    for (const taskId of [...this.queues.keys()]) {
      if (this.host.task(taskId)) this.drain(taskId)
      else this.drop(taskId)
    }
  }

  async request(task: Task, wanted: StartWish): Promise<StartAnswer> {
    const unattended = isUnattended(wanted)

    // Потолок трат - только плановым запускам: кнопку и слова человек жмёт сам и знает цену.
    if (unattended && isOverBudget(task, Date.now())) {
      await this.host.skip(task, wanted.dueAt, 'budget', '', wanted.trigger)
      await this.host.capped(task)

      return { way: 'skipped' }
    }

    // Прогон задания уже идёт. Пустой запуск (срок, «Run now», «Run again») ему ничего не
    // добавит: срок пропускается записью, нажатие - отказом «занято», двойной клик не даёт двух
    // прогонов подряд. Слова и найденное проверкой - новая работа: в очередь сразу за ним.
    if (this.busy(task.id)) {
      if (wanted.words || wanted.found) return this.enqueue(task.id, wanted)
      if (unattended) await this.host.skip(task, wanted.dueAt, 'busy', '', wanted.trigger)

      return { way: 'skipped' }
    }

    if (wanted.check && !wanted.found && task.kind === 'schedule' && task.check.command) {
      void this.checkThenStart(task, wanted).catch((error: unknown) =>
        console.warn('[tasks] проверка перед запуском упала:', error),
      )

      return { way: 'checking' }
    }

    return this.raise(task, wanted)
  }

  /** Прогон задания кончился: кнопкам - итог, очереди - следующий. */
  finished(run: TaskRun): void {
    const itemIds = this.following.get(run.id) ?? []
    const state = run.state === 'done' ? 'done' : run.state === 'stopped' ? 'stopped' : 'failed'

    this.following.delete(run.id)

    for (const itemId of itemIds) this.host.progress(itemId, state, run.id)

    this.drain(run.taskId)
  }

  /** Задание удалено: его очередь уходит, кнопкам - «остановлено». */
  drop(taskId: string): void {
    for (const left of this.queues.get(taskId) ?? []) this.tell(left, 'stopped', '')

    if (this.queues.delete(taskId)) this.saved()
  }

  /**
   * В очередь. Тот же запуск уже ждёт (двойное нажатие, кнопка на окне и на телефоне) - нажатие
   * присоединяется к нему и получит тот же итог. Очередь полна - отказ, а не «поставлено» молча.
   */
  private enqueue(taskId: string, wanted: StartWish): StartAnswer {
    const list = this.queues.get(taskId) ?? []
    const same = list.find((one) => sameWish(one, wanted))

    if (!same && list.length >= QUEUE_MAX) return { way: 'full' }

    if (same) same.itemIds = [...new Set([...same.itemIds, ...wanted.itemIds])]
    else list.push(wanted)

    this.queues.set(taskId, list)
    this.saved()
    this.tell(wanted, 'queued', '')

    return { way: 'queued' }
  }

  /**
   * Проверка, потом прогон с её выводом. Пока она идёт, задание занято: срок и кнопка не
   * поднимут вторую. Нашла работу, а прогон тем временем начал человек, - найденное ждёт в
   * очереди, а не теряется. Задание выключили, удалили или поменяли ему проверку, пока она шла, -
   * итога нет (TaskChecks сам его не пишет), прогона по сроку - тоже.
   */
  private async checkThenStart(task: Task, wanted: StartWish) {
    const found = await this.host.checks.check(task)
    const fresh = this.host.task(task.id)
    const stale =
      !found ||
      !fresh ||
      !sameCheck(fresh.check, task.check) ||
      (isUnattended(wanted) && !fresh.enabled)

    if (stale) {
      this.tell(wanted, 'stopped', '')
      this.drain(task.id)

      return
    }

    if (found.outcome === 'work') {
      await this.request(fresh, { ...wanted, check: false, found: found.text })

      return
    }

    const failed = found.outcome === 'failed'
    // Подробность пропуска - заголовок сбоя: по нему одинаковые сбои подряд сворачиваются.
    const headline = failed ? (found.detail.split('\n')[0] ?? '') : ''

    await this.host.skip(
      fresh,
      wanted.dueAt,
      failed ? 'checkFailed' : 'quiet',
      headline,
      wanted.trigger,
    )
    this.tell(wanted, failed ? 'failed' : 'quiet', '')
    this.drain(task.id)
  }

  private async raise(task: Task, wanted: StartWish): Promise<StartAnswer> {
    const prompt = runPrompt(task.prompt, wanted.found, wanted.words, wanted.wordsFrom)
    const run = await this.host.desk.start(task, wanted.trigger, wanted.dueAt, prompt)

    // Место заняли за долю секунды между проверкой и подъёмом.
    if (!run) return this.request(task, wanted)

    const ended = run.endedAt > 0

    if (!ended && wanted.itemIds.length > 0) this.following.set(run.id, wanted.itemIds)
    this.tell(wanted, ended ? 'failed' : 'running', run.id)

    // Не поднялся (нет CLI, папки): его конец пришёл, пока задание ещё поднималось, и очередь
    // тогда видела «занято». Следующий из очереди - сейчас, а не по концу чужого прогона.
    if (ended) this.drain(task.id)

    return { way: 'started', run }
  }

  private drain(taskId: string) {
    const list = this.queues.get(taskId)
    const task = this.host.task(taskId)

    if (!list?.length || this.busy(taskId)) return

    const next = list.shift()

    if (list.length === 0) this.queues.delete(taskId)
    this.saved()

    if (!next || !task) return

    void this.request(task, next).catch((error: unknown) =>
      console.warn('[tasks] запуск из очереди не поднялся:', error),
    )
  }

  private tell(wanted: StartWish, state: InboxProgressState, runId: string) {
    for (const itemId of wanted.itemIds) this.host.progress(itemId, state, runId)
  }

  private saved() {
    this.host.queue.save(this.queues)
    this.host.changed()
  }
}
