import type { TaskCode, TaskOutcome, TaskStarted } from '@shared/tasks'

import type { Command, CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import type { StepLogWire } from '@agentic-workstation/remote-protocol/scenario-wire-types'

import type { BridgePorts } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { TasksSources } from './desk-ports'
import { tailWindow } from './feed-window'
import type { Redact } from './fit'
import { done, fail } from './outcomes'
import { panelOf } from './panels'
import type { ProjectKeys } from './project-keys'
import { PAGE_ROWS, pageBefore, READ_BUDGET, feedWithRowAbove } from './reads-fit'
import { runWire, tasksWire, runQuestions } from './task-wire'

export type TaskCommand = Extract<Command, { name: `tasks.${string}` }>

/** Отказ IDE, у которой заданий ещё нет (не поднялись). */
const NOT_READY = 'notSupported'

const NO_LOG: StepLogWire = { found: false, items: [], hasEarlier: false }

/** Отказ заданий - их кодом: у телефона на него есть слова; пропавшее - notFound. */
const taskOutcome = (outcome: TaskOutcome | TaskStarted): Outcome =>
  outcome.ok ? done() : refusal(outcome.code)

const refusal = (code: TaskCode): Outcome =>
  code === 'taskGone' || code === 'runGone' ? fail('notFound') : fail('refused', code)

/**
 * Задания по расписанию и поручения с телефона (ADR 0259) - теми же методами TaskService, что у
 * вида Tasks окна. Задание и прогон - только проекта, который IDE телефону назвала (открытого или
 * недавнего): задания живут на уровне IDE, а не открытой вкладки.
 */
export class TaskCommands {
  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
    private readonly redact: () => Redact,
  ) {}

  async run(command: TaskCommand): Promise<Outcome> {
    const tasks = this.ports.desk?.sources?.tasks

    if (!tasks) return fail('refused', NOT_READY)

    switch (command.name) {
      case 'tasks.list':
        return this.list(tasks, command.args.projectKey)
      case 'tasks.run':
        return this.runView(tasks, command.args.runId)
      case 'tasks.log':
        return this.log(tasks, command.args)
      case 'tasks.runNow':
      case 'tasks.setEnabled':
      case 'tasks.skipNext':
        return this.taskAction(tasks, command)
      case 'tasks.openChat':
        return this.openChat(tasks, command.args.runId)
      default:
        return this.runAction(tasks, command)
    }
  }

  private list(tasks: TasksSources, projectKey: string): Outcome {
    const path = this.keys().pathOf(projectKey)

    if (!path) return fail('notFound')

    const wire = tasksWire(tasks.view(), path, this.clock(), this.redact())

    return wire ? done(wire) : fail('failed', 'tooBig')
  }

  private runView(tasks: TasksSources, runId: string): Outcome {
    const found = this.known(tasks, runId)

    if (!found) return fail('notFound')

    const { run, summary, projectKey } = found
    const wire = runWire(
      run,
      summary,
      {
        projectKey,
        goal: tasks.goal(runId),
        isGoal: tasks.view().tasks.find((task) => task.id === run.taskId)?.kind === 'goal',
        questions: runQuestions(this.ports.inbox?.sources?.items() ?? [], runId),
      },
      this.redact(),
    )

    return wire ? done(wire) : fail('failed', 'tooBig')
  }

  /**
   * Журнал прогона - его разговор той же лентой, что журнал шага сценария: конец, сколько влезло,
   * или страница выше before (сначала дочитав транскрипт, как «load earlier» окна).
   */
  private async log(tasks: TasksSources, args: CommandArgs<'tasks.log'>): Promise<Outcome> {
    if (!this.known(tasks, args.runId)) return fail('notFound')

    const redact = this.redact()
    const page = await tasks.log(args.runId, false)

    if (!page.found || !page.feed) return done(NO_LOG)

    if (args.before === undefined) {
      const tail = tailWindow(page.feed.items, READ_BUDGET, PAGE_ROWS, redact)

      return done({
        found: true,
        items: tail.items,
        steps: tail.steps,
        hasEarlier: tail.cut || page.feed.hasEarlier,
      })
    }

    const before = args.before
    const feed = await feedWithRowAbove(
      page.feed,
      before,
      async () => (await tasks.log(args.runId, true)).feed,
    )
    const above = feed && pageBefore(feed.items, before, feed.hasEarlier, redact)

    return above ? done({ found: true, ...above }) : fail('notFound')
  }

  private async taskAction(
    tasks: TasksSources,
    command: Extract<TaskCommand, { name: 'tasks.runNow' | 'tasks.setEnabled' | 'tasks.skipNext' }>,
  ): Promise<Outcome> {
    if (!this.knownTask(tasks, command.args.taskId)) return fail('notFound')

    switch (command.name) {
      case 'tasks.runNow':
        return taskOutcome(await tasks.runNow(command.args.taskId))
      case 'tasks.setEnabled':
        return taskOutcome(await tasks.setEnabled(command.args.taskId, command.args.enabled))
      case 'tasks.skipNext':
        return taskOutcome(await tasks.skipNext(command.args.taskId, command.args.skip))
    }
  }

  private async runAction(
    tasks: TasksSources,
    command: Extract<
      TaskCommand,
      { name: 'tasks.stop' | 'tasks.tell' | 'tasks.resume' | 'tasks.again' | 'tasks.wake' }
    >,
  ): Promise<Outcome> {
    const { runId } = command.args

    if (!this.known(tasks, runId)) return fail('notFound')

    switch (command.name) {
      case 'tasks.stop':
        return taskOutcome(tasks.stop(runId))
      case 'tasks.tell':
        return taskOutcome(await tasks.tell(runId, command.args.text))
      case 'tasks.resume':
        return taskOutcome(await tasks.resume(runId))
      case 'tasks.again':
        return taskOutcome(await tasks.again(runId))
      case 'tasks.wake':
        return taskOutcome(await tasks.wake(runId))
    }
  }

  /**
   * Разговор прогона - вкладкой панели его провайдера; телефону - куда перейти. Вкладку находим
   * по сессии прогона в его проекте: так же, как панель открыла её из истории.
   */
  private async openChat(tasks: TasksSources, runId: string): Promise<Outcome> {
    const found = this.known(tasks, runId)

    if (!found) return fail('notFound')

    const opened = await tasks.openChat(runId)

    if (!opened.ok) return refusal(opened.code)

    const { run, projectKey } = found
    const conversation = panelOf(this.ports.panels, run.provider)
      ?.getState()
      .conversations.find(
        (one) => one.projectPath === run.projectPath && one.sessionId === run.sessionId,
      )

    return conversation
      ? done({ projectKey, conversationId: conversation.id })
      : fail('refused', 'noTranscript')
  }

  /** Прогон проекта, который IDE телефону назвала; чужой и пропавший - null. */
  private known(tasks: TasksSources, runId: string) {
    const run = tasks.run(runId)
    const summary = tasks.view().runs.find((one) => one.id === runId)

    if (!run || !summary) return null

    const keys = this.keys()
    const projectKey = keys.keyOf(run.projectPath)

    return keys.pathOf(projectKey) ? { run, summary, projectKey } : null
  }

  private knownTask(tasks: TasksSources, taskId: string): boolean {
    const task = tasks.view().tasks.find((one) => one.id === taskId)
    const keys = this.keys()

    return !!task && keys.pathOf(keys.keyOf(task.projectPath)) !== null
  }

  /** Формат часов IDE (ADR 0206): срок задания телефон пишет так же, как окно. */
  private clock() {
    return this.ports.planning?.sources?.calendar.clockFormat() ?? '24h'
  }
}
