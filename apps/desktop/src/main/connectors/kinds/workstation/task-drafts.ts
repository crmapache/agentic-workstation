import type { PermissionMode } from '@shared/conversation'
import { DEFAULT_GOAL } from '@shared/goals'
import { isRecord } from '@shared/records'
import { spentToday } from '@shared/task-spend'
import {
  NO_CHECK,
  TASK_KINDS,
  TASK_MODES,
  TASK_STEPS,
  WINDOWS_MAX,
  DEFAULT_STEP,
  TASK_REPEATS,
} from '@shared/tasks'
import type { Task, TaskMode, TaskDraft, TaskWindow, TaskSchedule } from '@shared/tasks'

import { numberArg, stringArg, booleanArg, ArgumentError } from '../native-tools'
import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { isWithin } from './mode-freedom'
import { backgroundOf } from './task-check-args'
import {
  timeOf,
  clockOf,
  oneOfArg,
  minutesOf,
  recordArg,
  unattendedProviderArg,
} from './workstation-args'
import { taskError } from './workstation-words'

const PREVIEW_MAX = 400

/** Ритм модели - теми же словами, что она пишет в save_task; поля чужого ритма не показываются. */
const scheduleView = (schedule: TaskSchedule) =>
  schedule.repeat === 'interval'
    ? {
        repeat: schedule.repeat,
        every: schedule.every,
        days: schedule.days,
        windows: schedule.windows.map(({ from, to }) => ({ from: clockOf(from), to: clockOf(to) })),
      }
    : {
        repeat: schedule.repeat,
        at: clockOf(schedule.at),
        ...(schedule.repeat === 'weekly' && { days: schedule.days }),
        ...(schedule.repeat === 'monthly' && { monthDay: schedule.monthDay }),
        ...(schedule.repeat === 'once' && { date: schedule.date }),
      }

/** Проверка перед запуском и её последний итог (ADR 0241) - теми же словами, что в save_task. */
const checkView = (task: Task) =>
  task.check.command
    ? {
        check: {
          command: task.check.command,
          timeout_sec: task.check.timeoutSec,
          ...(task.check.browser && { browser: task.check.browser }),
          ...(task.checkState.at > 0 && {
            last: {
              at: timeOf(task.checkState.at),
              outcome: task.checkState.outcome,
              ...(task.checkState.detail && { detail: task.checkState.detail.slice(0, 400) }),
            },
          }),
        },
      }
    : {}

export const taskView = (task: Task, now = Date.now()) => ({
  id: task.id,
  kind: task.kind,
  name: task.name,
  project: task.projectPath,
  prompt: task.prompt.length > PREVIEW_MAX ? `${task.prompt.slice(0, PREVIEW_MAX)}…` : task.prompt,
  ...(task.kind === 'schedule' && { schedule: scheduleView(task.schedule) }),
  ...(task.kind === 'schedule' && checkView(task)),
  enabled: task.enabled,
  next: timeOf(task.nextAt),
  ...(task.skipAt > 0 && task.skipAt === task.nextAt && { nextSkipped: true }),
  provider: task.provider,
  model: task.model,
  effort: task.effort,
  permissionMode: task.permissionMode,
  instructions: task.instructions,
  ...(task.dailyBudgetUsd > 0 && { dailyBudgetUsd: task.dailyBudgetUsd }),
  spentTodayUsd: spentToday(task, now),
})

/** Новое задание так же, как его открывает форма окна: каждый будний день в девять. */
const blankDraft = (projectPath: string): TaskDraft => ({
  id: null,
  kind: 'schedule',
  name: '',
  projectPath,
  prompt: '',
  schedule: {
    repeat: 'daily',
    at: 9 * 60,
    days: [1, 2, 3, 4, 5],
    monthDay: 1,
    date: '',
    every: DEFAULT_STEP,
    windows: [],
  },
  enabled: true,
  catchUp: true,
  report: true,
  provider: 'claude',
  model: '',
  effort: '',
  permissionMode: 'default',
  goal: DEFAULT_GOAL,
  check: NO_CHECK,
  instructions: 'full',
  dailyBudgetUsd: 0,
})

/** Прежнее задание как черновик: сроки считает главный процесс заново. */
const keptOf = ({
  createdAt: _c,
  updatedAt: _u,
  nextAt: _n,
  skipAt: _s,
  checkState: _k,
  spend: _p,
  ...task
}: Task): TaskDraft => task

/** Дни недели: только 1-7, воскресенье - 7, а не 0 (у cron и getDay оно 0 - модель путает). */
const daysArg = (value: unknown, key: string): number[] | undefined => {
  if (value === undefined || value === null) return undefined

  if (
    !Array.isArray(value) ||
    !value.every((day) => Number.isInteger(day) && day >= 1 && day <= 7)
  ) {
    throw new ArgumentError(`"${key}" is a list of weekdays: 1 Monday ... 7 Sunday`)
  }

  return value as number[]
}

/** Шаг interval: только из списка - форма окна другого не покажет. */
const everyArg = (value: unknown, fallback: number): number => {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'number' || !TASK_STEPS.includes(value)) {
    throw new ArgumentError(`"schedule.every" is minutes, one of: ${TASK_STEPS.join(', ')}`)
  }

  return value
}

/** Окна interval: список {from, to} в HH:MM, не больше WINDOWS_MAX; пустой - весь день. */
const windowsArg = (value: unknown): TaskWindow[] | undefined => {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value) || value.length > WINDOWS_MAX) {
    throw new ArgumentError(`"schedule.windows" is a list of up to ${WINDOWS_MAX} {from, to}`)
  }

  return value.map((window: unknown, index) => {
    const key = `schedule.windows[${index}]`

    if (!isRecord(window)) throw new ArgumentError(`"${key}" is {from, to}`)

    return {
      from: minutesOf(window['from'], `${key}.from`),
      to: minutesOf(window['to'], `${key}.to`),
    }
  })
}

/** Ритм из аргумента поверх прежнего: модель называет только то, что меняет. */
const scheduleArg = (args: Record<string, unknown>, base: TaskSchedule): TaskSchedule => {
  const value = recordArg(args, 'schedule')

  if (!value) return base

  return {
    repeat: value['repeat'] === undefined ? base.repeat : oneOfArg(value, 'repeat', TASK_REPEATS),
    at: value['at'] === undefined ? base.at : minutesOf(value['at'], 'schedule.at'),
    days: daysArg(value['days'], 'schedule.days') ?? base.days,
    monthDay: numberArg(value, 'month_day', { min: 1, max: 31, fallback: base.monthDay }),
    date: stringArg(value, 'date') ?? base.date,
    every: everyArg(value['every'], base.every),
    windows: windowsArg(value['windows']) ?? base.windows,
  }
}

/** Режим вкладки как режим задания: плана у задания нет (никто не одобрит), он - «спрашивать». */
const asTaskMode = (mode: PermissionMode | undefined): TaskMode =>
  TASK_MODES.find((one) => one === mode) ?? 'default'

/** Строка поля: нет поля - undefined (оставить прежнее), пустая строка - сброс к умолчанию. */
const textArg = (args: Record<string, unknown>, key: string): string | undefined =>
  args[key] === '' ? '' : stringArg(args, key)

/**
 * Модель, усилие и режим задания. Смена провайдера - как в форме окна (`switchedTo`): модель и
 * усилие - его по умолчанию (имена моделей у провайдеров свои). Режим нового задания - режим новых
 * вкладок человека у провайдера в этом проекте (ADR 0121): человек его уже выбрал для работы
 * агента, и задание от агента не стоит потом на каждом клике. Он же потолок: выше агент не
 * поднимает, ниже - сколько угодно. Правка режим не трогает; при смене провайдера чужой режим -
 * к режиму новых вкладок нового. Названный режим, которого у провайдера нет, - отказ.
 */
const runnerOf = async (
  args: Record<string, unknown>,
  base: TaskDraft,
  fresh: boolean,
  ports: WorkstationPorts,
) => {
  const provider = unattendedProviderArg(args) ?? base.provider
  const switched = provider !== base.provider
  const port = ports.panels().find((one) => one.provider === provider)
  const modes = port?.info()?.modes ?? null
  const fits = (mode: TaskMode) => !modes || mode === 'default' || modes.some((one) => one === mode)
  const human = asTaskMode(await port?.newTabMode?.(base.projectPath))
  const ceiling = fits(human) ? human : 'default'
  const named =
    args['permission_mode'] === undefined ? null : oneOfArg(args, 'permission_mode', TASK_MODES)

  if (named && !fits(named)) {
    throw new ArgumentError(`${provider} has no permission mode ${named}.`)
  }

  // Свой прежний режим задания - не повышение: его уже поставил человек или потолок того дня.
  if (named && named !== base.permissionMode && !isWithin(named, ceiling)) {
    const allowed = TASK_MODES.filter((mode) => fits(mode) && isWithin(mode, ceiling))

    throw new ArgumentError(
      `Only the person sets permission mode ${named}, in the task window: the person's mode for new chats is ${ceiling}. You can set ${allowed.join(', ')}.`,
    )
  }

  const kept = fresh || !fits(base.permissionMode) ? ceiling : base.permissionMode

  return {
    runner: {
      provider,
      model: textArg(args, 'model') ?? (switched ? '' : base.model),
      effort: textArg(args, 'effort') ?? (switched ? '' : base.effort),
      permissionMode: named ?? kept,
    },
    ceiling,
  }
}

/** Задание из аргументов: правка - поверх прежнего, новое - поверх пустого формы. */
export const draftOf = async (
  args: Record<string, unknown>,
  ports: WorkstationPorts,
  ownProject: () => string,
): Promise<TaskDraft> => {
  const taskId = stringArg(args, 'task_id')
  const previous = taskId ? ports.tasks.task(taskId) : undefined

  if (taskId && !previous) throw taskError('taskGone')

  const base: TaskDraft = previous ? keptOf(previous) : blankDraft(ownProject())
  const pick = <T>(value: T | undefined, fallback: T): T => value ?? fallback
  // Перенос в другой проект - только названным проектом: пустое поле - не «сюда».
  const moved = typeof args['project'] === 'string' && args['project'].trim() !== ''
  const projectPath = moved ? ownProject() : base.projectPath

  const { runner, ceiling } = await runnerOf(args, { ...base, projectPath }, !previous, ports)

  return {
    ...base,
    ...backgroundOf(args, base, { provider: runner.provider, ceiling }),
    kind: args['kind'] === undefined ? base.kind : oneOfArg(args, 'kind', TASK_KINDS),
    name: pick(stringArg(args, 'name'), base.name),
    projectPath,
    prompt: pick(stringArg(args, 'prompt'), base.prompt),
    schedule: scheduleArg(args, base.schedule),
    enabled: booleanArg(args, 'enabled', base.enabled),
    catchUp: booleanArg(args, 'catch_up', base.catchUp),
    report: booleanArg(args, 'report', base.report),
    ...runner,
  }
}
