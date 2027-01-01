import type { ProviderId } from '@shared/providers'
import { isRecord } from '@shared/records'
import type { TaskMode, TaskCheck, TaskDraft, TaskInstructions } from '@shared/tasks'
import {
  NO_CHECK,
  DAILY_BUDGET_MAX,
  CHECK_ORIGINS_MAX,
  CHECK_TIMEOUT_MAX,
  CHECK_TIMEOUT_MIN,
  TASK_INSTRUCTIONS,
  instructionLevelsOf,
  CHECK_TIMEOUT_DEFAULT,
} from '@shared/tasks'

import { ArgumentError } from '../native-tools'
import { originOf, CHECK_COMMAND_MAX } from '../../../tasks/task-check-parse'
import { isWithin } from './mode-freedom'
import { oneOfArg } from './workstation-args'

/**
 * Аргументы save_task для фоновой работы (ADR 0241, 0242, 0244): проверка перед запуском,
 * инструкции прогона и потолок трат в день. Только то, что модель назвала, - поверх прежнего.
 */

/** Описание поля check для модели: команда, её вывод и браузер. */
// Тип - один объект, без ['object', 'null']: Gemini (Antigravity) не принимает список типов.
export const CHECK_ARG = {
  type: 'object',
  description: [
    'A check the IDE runs before every scheduled run (and run_now without text), without a model: a shell command in the project folder.',
    'Exit 0 with empty stdout - no run at all, it costs nothing (a quiet "nothing new" line in the history); exit 0 with output - the run starts and gets the output: in place of {{check}} in the prompt, or as a block at the end; any other exit or the timeout - one failure notification with stderr (the same error again does not repeat it, recovery says so once).',
    'The command gets AW_CHECK_STATE_DIR (a folder that is kept between checks: remember what was already reported there), AW_CHECK_SINCE (ISO time of the last good check) and AW_TASK_ID.',
    `browser: reads pages of the person's Chrome in a background tab that stays open and never becomes active: the command gets AW_BROWSER_URL and AW_BROWSER_TOKEN, valid only until the check ends, and does curl -s -H "Authorization: Bearer $AW_BROWSER_TOKEN" --data-binary @read.js "$AW_BROWSER_URL?url=https://host/page" (read.js is one JS expression; a promise is awaited) - the answer is {"ok": true, "value": ...}. Only the listed origins (up to ${CHECK_ORIGINS_MAX}) can be read.`,
    'An empty command (or null for the whole check) removes it; null browser removes the browser.',
  ].join(' '),
  properties: {
    command: { type: 'string', description: `Up to ${CHECK_COMMAND_MAX} characters.` },
    timeout_sec: {
      type: 'number',
      description: `${CHECK_TIMEOUT_MIN}-${CHECK_TIMEOUT_MAX}, default ${CHECK_TIMEOUT_DEFAULT}.`,
    },
    browser: {
      type: 'object',
      properties: {
        profile: { type: 'string', description: 'Chrome profile name; empty - the project one.' },
        origins: { type: 'array', items: { type: 'string' }, description: 'https://host' },
      },
    },
  },
}

export const INSTRUCTIONS_ARG = {
  type: 'string',
  enum: [...TASK_INSTRUCTIONS],
  description:
    "What a run reads besides its prompt. full (default) - like a chat tab: CLAUDE.md files, memory, settings, hooks, plugins and skills. project - without the person's own global layer, with the project CLAUDE.md, hooks and settings (Claude Code only). taskOnly - only the prompt and the IDE connectors: the cheapest start, for a run whose prompt says everything (Claude Code only). In a project that uses only its own harness (list_harness: projectHarnessOnly) full works without the person's own layer too.",
}

export const BUDGET_ARG = {
  type: 'number',
  description: `Spending cap per local day in US dollars (up to ${DAILY_BUDGET_MAX}); when reached, scheduled runs are skipped until the end of the day with one notification. 0 - no cap.`,
}

/** Проверка из аргумента; null - убрать, нет поля - прежняя. */
const checkArg = (value: unknown, base: TaskCheck): TaskCheck => {
  if (value === undefined) return base
  if (value === null) return NO_CHECK
  if (!isRecord(value))
    throw new ArgumentError('"check" is {command, timeout_sec, browser} or null')

  const command = value['command'] === undefined ? base.command : value['command']

  if (typeof command !== 'string' || command.length > CHECK_COMMAND_MAX) {
    throw new ArgumentError(
      `"check.command" is a shell command up to ${CHECK_COMMAND_MAX} characters`,
    )
  }

  const timeout = value['timeout_sec'] ?? base.timeoutSec

  if (typeof timeout !== 'number' || timeout < CHECK_TIMEOUT_MIN || timeout > CHECK_TIMEOUT_MAX) {
    throw new ArgumentError(
      `"check.timeout_sec" is ${CHECK_TIMEOUT_MIN}-${CHECK_TIMEOUT_MAX} seconds`,
    )
  }

  return {
    command: command.trim(),
    timeoutSec: Math.round(timeout),
    browser: browserArg(value['browser'], base),
  }
}

const browserArg = (value: unknown, base: TaskCheck): TaskCheck['browser'] => {
  if (value === undefined) return base.browser
  if (value === null) return null
  if (!isRecord(value)) throw new ArgumentError('"check.browser" is {profile, origins} or null')

  const origins = value['origins']

  if (
    !Array.isArray(origins) ||
    origins.length === 0 ||
    origins.length > CHECK_ORIGINS_MAX ||
    origins.some((one) => typeof one !== 'string' || !originOf(one))
  ) {
    throw new ArgumentError(
      `"check.browser.origins" is 1-${CHECK_ORIGINS_MAX} addresses like https://teams.microsoft.com`,
    )
  }

  return {
    profile: typeof value['profile'] === 'string' ? value['profile'].trim() : '',
    origins: origins.map((one: string) => originOf(one) ?? one),
  }
}

/**
 * Проверка, инструкции и потолок поверх прежнего. Проверку агент ставит или меняет, только если
 * человек дал его новым вкладкам запускать команды без вопроса (auto, bypassPermissions): команда
 * проверки идёт без вопроса и с Chrome человека, и иначе задание стало бы обходом его разрешений
 * (как режим задания, ADR 0121). Убрать проверку можно всегда.
 */
export const backgroundOf = (
  args: Record<string, unknown>,
  base: TaskDraft,
  runner: { provider: ProviderId; ceiling: TaskMode },
): Pick<TaskDraft, 'check' | 'instructions' | 'dailyBudgetUsd'> => {
  const { provider, ceiling } = runner
  const check = checkArg(args['check'], base.check)
  const changed = JSON.stringify(check) !== JSON.stringify(base.check)

  if (changed && check.command && !isWithin('auto', ceiling)) {
    throw new ArgumentError(
      `Only the person sets a check command, in the task window (Check before run): it runs without asking, and the person's mode for new chats is ${ceiling}. Tell them what to put there.`,
    )
  }

  const budget = args['daily_budget_usd']

  if (
    budget !== undefined &&
    (typeof budget !== 'number' || budget < 0 || budget > DAILY_BUDGET_MAX)
  ) {
    throw new ArgumentError(`"daily_budget_usd" is 0-${DAILY_BUDGET_MAX}`)
  }

  const levels = instructionLevelsOf(provider)
  const named =
    args['instructions'] === undefined
      ? null
      : oneOfArg<TaskInstructions>(args, 'instructions', TASK_INSTRUCTIONS)

  if (named && !levels.includes(named)) {
    throw new ArgumentError(`${provider} runs a task only with full instructions.`)
  }

  return {
    check,
    // Смена провайдера: уровень, которого новый не держит, - полные, как в форме окна.
    instructions: named ?? (levels.includes(base.instructions) ? base.instructions : 'full'),
    dailyBudgetUsd: typeof budget === 'number' ? budget : base.dailyBudgetUsd,
  }
}
