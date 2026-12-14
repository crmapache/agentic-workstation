import type { CliTask, AgentStep, ToolFeedItem, CliTaskOutcome } from '@shared/conversation-feed'
import { isRecord } from '@shared/records'

import { stringField } from '../cli/cli-messages'
import { MONITOR_CALL, MAX_AGENT_STEPS } from './agent-tasks.constants'

/**
 * Задача CLI за вызовом - чистые части её учёта (`AgentTasks`): заготовка, исход по слову CLI,
 * вид задачи по вызову, журнал шагов и разбор уведомления из транскрипта.
 */
export const newTask = (
  taskId: string,
  kind: CliTask['kind'],
  background: boolean,
  startedAt: number,
): CliTask => ({
  taskId,
  kind,
  background,
  startedAt,
  endedAt: 0,
  activity: '',
  steps: [],
  trimmed: 0,
  fleet: null,
  outcome: null,
  summary: '',
})

export const outcomeOf = (status: string): CliTaskOutcome =>
  status === 'failed'
    ? 'failed'
    : status === 'stopped' || status === 'killed'
      ? 'stopped'
      : 'completed'

export const kindOfCall = (name: string): CliTask['kind'] =>
  name === 'Workflow' ? 'workflow' : 'agent'

/** Задача за процессом CLI, а не за агентом: фоновая команда или наблюдатель. */
export type ShellKind = Extract<CliTask['kind'], 'command' | 'monitor'>

/** Фоновая команда - Bash с run_in_background; долгая обычная идёт тем же каналом, но видна своей карточкой. */
export const isBackgroundCommand = (call: ToolFeedItem) =>
  call.name === 'Bash' && call.input['run_in_background'] === true

/** Чья задача local_bash или monitor_ws: наблюдателя, фоновой команды или ничья из наших. */
export const shellKindOf = (call: ToolFeedItem): ShellKind | null => {
  if (call.name === MONITOR_CALL) return 'monitor'

  return isBackgroundCommand(call) ? 'command' : null
}

/** Задача команды или наблюдателя: шагов агента у неё нет, конец закрывает задачу, а не карточку. */
export const isShellTask = (task: CliTask | undefined) =>
  task?.kind === 'command' || task?.kind === 'monitor'

/** Как назвать фоновую задачу в ленте: её описание, без него - сама команда или адрес. */
export const shellName = ({ action }: ToolFeedItem) => {
  if (action.kind === 'command') return action.description || action.command
  if (action.kind === 'monitor') return action.description || action.command || action.url

  return ''
}

export const tagOf = (pattern: RegExp, text: string) => pattern.exec(text)?.[1]?.trim() ?? ''

/** Текст сообщения транскрипта: строка или текстовые блоки. */
export const textOf = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''

  return content
    .filter(isRecord)
    .filter((block) => block['type'] === 'text')
    .map((block) => stringField(block, 'text'))
    .join('\n')
}

/** Шаг в журнал агента: старые срезаются пределом, срезанные считаются числом. */
export const withStep = (task: CliTask, step: AgentStep): Pick<CliTask, 'steps' | 'trimmed'> => {
  const steps = [...task.steps, step]
  const over = steps.length - MAX_AGENT_STEPS

  return over > 0
    ? { steps: steps.slice(over), trimmed: task.trimmed + over }
    : { steps, trimmed: task.trimmed }
}
