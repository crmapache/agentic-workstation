import { TASK_KINDS, TASK_MODES, TASK_STEPS, WINDOWS_MAX, TASK_REPEATS } from '@shared/tasks'

import { stringArg } from '../native-tools'
import type { NativeTool } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { CHECK_ARG, BUDGET_ARG, INSTRUCTIONS_ARG } from './task-check-args'
import { draftOf, taskView } from './task-drafts'
import { timeOf, oneOfArg, projectOf, listScopeOf, PROJECT_ARG } from './workstation-args'
import { taskError } from './workstation-words'

const TASK_ACTIONS = ['run_now', 'enable', 'disable', 'skip_next', 'unskip', 'remove'] as const

const TASK_RUN_ACTIONS = ['stop', 'tell', 'wake'] as const

/** Что сказать модели, когда прогон не поднялся сразу. */
const RUN_WAYS = {
  checking:
    'The check runs first; the run starts only if it finds work. list_tasks shows how it went.',
  queued: 'A run of this task is going: this one starts right after it ends.',
}

/** Задания по расписанию и поручения (ADR 0069, 0080): посмотреть, завести, вести прогоны. */
export const TASK_TOOLS: NativeTool<WorkstationPorts>[] = [
  {
    name: 'list_tasks',
    description:
      'Tasks of the IDE: a prompt it runs on a schedule (kind schedule) or a goal it pursues until done (kind goal), each in its own conversation without a tab, and their latest runs.',
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: {
        project: PROJECT_ARG,
        all_projects: { type: 'boolean', description: 'Tasks of every project. Default false.' },
      },
    },
    run: (args, ports, call) => {
      const view = ports.tasks.view()
      const path = listScopeOf(args, call, ports.projects)
      const tasks = view.tasks.filter((task) => !path || task.projectPath === path)
      const ids = new Set(tasks.map((task) => task.id))

      return Promise.resolve({
        tasks: tasks.map((task) => ({
          ...taskView(task),
          ...(view.checking.includes(task.id) && { checkingNow: true }),
          ...(view.queued[task.id] && { queuedRuns: view.queued[task.id] }),
        })),
        latestRuns: view.runs
          .filter((run) => ids.has(run.taskId))
          .slice(0, 20)
          .map((run) => ({
            runId: run.id,
            taskId: run.taskId,
            task: run.taskName,
            state: run.state,
            trigger: run.trigger,
            started: timeOf(run.startedAt),
            ended: timeOf(run.endedAt),
            preview: run.preview,
            ...(run.failure && { failure: run.failure }),
            ...(run.skip && { skip: run.skip }),
            ...(run.folded > 1 && { times: run.folded }),
            ...(run.skip && run.detail && { detail: run.detail }),
            ...(run.costUsd > 0 && { costUsd: run.costUsd }),
            ...(run.asking > 0 && { waitingOnPerson: run.asking }),
          })),
      })
    },
  },
  {
    name: 'get_task_run',
    description: 'A task run in full, with its report (the last words of the run).',
    access: 'read',
    inputSchema: {
      type: 'object',
      properties: { run_id: { type: 'string' } },
      required: ['run_id'],
    },
    run: (args, ports) => {
      const run = ports.tasks.run(stringArg(args, 'run_id', true))

      if (!run) throw taskError('runGone')

      return Promise.resolve({
        ...run,
        startedAt: timeOf(run.startedAt),
        endedAt: timeOf(run.endedAt),
        dueAt: timeOf(run.dueAt),
        updatedAt: timeOf(run.updatedAt),
      })
    },
  },
  {
    name: 'save_task',
    description: [
      'Create a task, or change one (task_id: give only what changes).',
      'schedule.repeat: manual (only by hand), once (date YYYY-MM-DD at), interval (every, days, windows), daily, weekly (days 1 Monday...7 Sunday), monthly (month_day). at is HH:MM local time.',
      `interval: a run every N minutes (every: ${TASK_STEPS.join(', ')}) on days (1 Monday...7 Sunday, empty - every day) inside windows [{from, to}] HH:MM local: first run at from, then every step while not later than to (to included); to earlier than from runs past midnight; no windows - all day from 00:00. Every hour at :30 is windows [{from: "00:30", to: "23:30"}], every 30 minutes on weekdays 9 to 18 is every 30, days [1,2,3,4,5], windows [{from: "09:00", to: "18:00"}]. Up to ${WINDOWS_MAX} windows.`,
      'kind goal: a goal pursued until done, the prompt says what result is wanted; no schedule.',
      "permission_mode: leave it out - a new task gets the person's mode for new chats of that provider. You may set a narrower one (default sends every permission question to the notifications and waits for the person, readOnly lets it only read: Codex, open models), never a freer one.",
    ].join(' '),
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        task_id: { type: 'string' },
        project: PROJECT_ARG,
        kind: { type: 'string', enum: [...TASK_KINDS] },
        name: { type: 'string' },
        prompt: { type: 'string' },
        schedule: {
          type: 'object',
          properties: {
            repeat: { type: 'string', enum: [...TASK_REPEATS] },
            at: { type: 'string', description: 'HH:MM' },
            days: { type: 'array', items: { type: 'number' } },
            month_day: { type: 'number' },
            date: { type: 'string', description: 'YYYY-MM-DD for once.' },
            every: { type: 'number', enum: [...TASK_STEPS], description: 'Minutes, for interval.' },
            windows: {
              type: 'array',
              description: 'For interval; an empty list - all day.',
              items: {
                type: 'object',
                properties: {
                  from: { type: 'string', description: 'HH:MM' },
                  to: { type: 'string', description: 'HH:MM' },
                },
                required: ['from', 'to'],
              },
            },
          },
        },
        enabled: { type: 'boolean' },
        catch_up: {
          type: 'boolean',
          description: 'Run once as soon as the IDE is back after a missed time. Default true.',
        },
        report: { type: 'boolean', description: 'Post the report of every run. Default true.' },
        provider: {
          type: 'string',
          description: 'claude, codex, kimi or opencode (antigravity works only in its own chat).',
        },
        check: CHECK_ARG,
        instructions: INSTRUCTIONS_ARG,
        daily_budget_usd: BUDGET_ARG,
        model: { type: 'string', description: 'Empty - the default of a new tab.' },
        effort: { type: 'string' },
        permission_mode: { type: 'string', enum: [...TASK_MODES] },
      },
    },
    run: async (args, ports, call) => {
      const draft = await draftOf(args, ports, () => projectOf(args, call, ports.projects))
      const saved = await ports.tasks.save(draft)

      if (!saved.ok) throw taskError(saved.code)

      const task = ports.tasks.task(saved.taskId)

      return task ? taskView(task) : { taskId: saved.taskId }
    },
  },
  {
    name: 'task_action',
    description:
      "Act on a task: run_now (out of schedule; without text a task with a check runs it first and starts only if it finds work; with text it starts right away and gets the text as your words, never as the person's; if a run of the task is going, this one waits for it to end), enable, disable, skip_next (skip only the next scheduled time), unskip, remove (its past runs stay).",
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        task_id: { type: 'string' },
        action: { type: 'string', enum: [...TASK_ACTIONS] },
        text: { type: 'string', description: 'run_now: words for this run. Optional.' },
      },
      required: ['task_id', 'action'],
    },
    run: async (args, ports) => {
      const taskId = stringArg(args, 'task_id', true)
      const action = oneOfArg(args, 'action', TASK_ACTIONS)

      if (action === 'run_now') {
        const text = stringArg(args, 'text') ?? ''
        // Слова от модели (или программы снаружи, ADR 0090) - не кнопка человека: не одобрение.
        const started = await ports.tasks.runNow(taskId, { text, from: 'agent', itemId: '' })

        if (!started.ok) throw taskError(started.code)

        return started.way === 'started'
          ? { runId: started.runId }
          : { [started.way]: true, note: RUN_WAYS[started.way] }
      }

      const outcome =
        action === 'remove'
          ? await ports.tasks.remove(taskId)
          : action === 'enable' || action === 'disable'
            ? await ports.tasks.setEnabled(taskId, action === 'enable')
            : await ports.tasks.skipNext(taskId, action === 'skip_next')

      if (!outcome.ok) throw taskError(outcome.code)

      return { done: true }
    },
  },
  {
    name: 'task_run_action',
    description:
      'Act on a task run: stop it; tell (text: to a running run - its next message, to a finished one - it continues the conversation); wake a sleeping goal now.',
    access: 'write',
    inputSchema: {
      type: 'object',
      properties: {
        run_id: { type: 'string' },
        action: { type: 'string', enum: [...TASK_RUN_ACTIONS] },
        text: { type: 'string' },
      },
      required: ['run_id', 'action'],
    },
    run: async (args, ports) => {
      const runId = stringArg(args, 'run_id', true)
      const action = oneOfArg(args, 'action', TASK_RUN_ACTIONS)
      const outcome =
        action === 'stop'
          ? ports.tasks.stop(runId)
          : action === 'wake'
            ? await ports.tasks.wake(runId)
            : await ports.tasks.tell(runId, stringArg(args, 'text', true))

      if (!outcome.ok) throw taskError(outcome.code)

      return { done: true }
    },
  },
]
