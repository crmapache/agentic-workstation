import type { ScenarioHourRequest, ScenarioQueueAction } from '@shared/claude-scenario-view'
import type { ClaudeScenariosInvokeContract } from '@shared/ipc/claude-scenarios.contract'

import type { WorkspaceService } from '../workspace/workspace-service'
import type { ScenarioService } from '../claude/scenario/scenario-service'
import { parseOutgoing } from './claude-validate'
import type { InvokeHandlers } from './handle'
import { assertOneOf, assertString } from './validate'
import { projectRootOf } from './workspace-handlers'

/** Описание круга работ и ответы - текст человека, но не роман. */
const MAX_TEXT = 20_000

/** id сценария, прогона, записи очереди или расписания - имя файла: буквы, цифры, дефис. */
const idOf = (value: unknown, name: string): string => {
  assertString(value, name)

  if (!/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new Error(`Недопустимый id в поле ${name}`)

  return value
}

/** Пусто или id - «в конец» у перестановки, «новое» у расписания. */
const idOrEmpty = (value: unknown, name: string): string => (value === '' ? '' : idOf(value, name))

const textOf = (value: unknown, name: string): string => {
  assertString(value, name)

  return value.slice(0, MAX_TEXT)
}

/** Ответы на вопросы сценария: имя - строка, значение - строка. */
const answersOf = (value: unknown): Record<string, string> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([name, answer]) =>
      typeof answer === 'string' && name.length <= 100 ? [[name, answer.slice(0, MAX_TEXT)]] : [],
    ),
  )
}

const queueActionOf = (value: unknown): ScenarioQueueAction => {
  const raw = (value ?? {}) as Record<string, unknown>
  const kind = assertOneOf(
    raw['kind'],
    ['remove', 'move', 'mode', 'goOn', 'clear'] as const,
    'kind',
  )

  if (kind === 'goOn' || kind === 'clear') return { kind }
  if (kind === 'remove') return { kind, entryId: idOf(raw['entryId'], 'entryId') }
  if (kind === 'move') {
    const by = typeof raw['by'] === 'number' && Number.isInteger(raw['by']) ? raw['by'] : 0

    return { kind, entryId: idOf(raw['entryId'], 'entryId'), by }
  }

  return {
    kind,
    entryId: idOf(raw['entryId'], 'entryId'),
    afterSuccess: raw['afterSuccess'] !== false,
  }
}

const hourOf = (value: unknown): ScenarioHourRequest => {
  const raw = (value ?? {}) as Record<string, unknown>
  const number = (name: string) => (typeof raw[name] === 'number' ? raw[name] : 0)

  return {
    scenarioId: idOf(raw['scenarioId'], 'scenarioId'),
    scope: textOf(raw['scope'], 'scope'),
    scheduleId: idOrEmpty(raw['scheduleId'], 'scheduleId'),
    at: number('at'),
    repeat: textOf(raw['repeat'], 'repeat'),
    weekday: number('weekday'),
    inputs: answersOf(raw['inputs']),
  }
}

/**
 * Каналы сценариев панели Claude Code: проект - только открытый, по id вкладки проекта, id -
 * только похожие на имя файла (встают в путь). Логика - в main/claude/scenario.
 */
export const createClaudeScenariosHandlers = (
  workspace: WorkspaceService,
  scenarios: ScenarioService,
): Pick<InvokeHandlers, keyof ClaudeScenariosInvokeContract> => {
  const root = (projectId: unknown) => projectRootOf(workspace, projectId)

  return {
    'claudeScenarios:list': ({ projectId }) => scenarios.list(root(projectId)),
    'claudeScenarios:live': ({ projectId }) => {
      const projectPath = root(projectId)

      return { projectPath, runs: scenarios.live(projectPath) }
    },
    'claudeScenarios:fetch': ({ projectId, id, scope }) =>
      scenarios.fetch(root(projectId), idOf(id, 'id'), textOf(scope, 'scope')),
    'claudeScenarios:save': ({ projectId, scenario, scope }) =>
      scenarios.save(root(projectId), scenario, textOf(scope, 'scope')),
    'claudeScenarios:delete': ({ projectId, id, scope }) =>
      scenarios.delete(root(projectId), idOf(id, 'id'), textOf(scope, 'scope')),
    'claudeScenarios:duplicate': ({ projectId, id, scope }) =>
      scenarios.duplicate(root(projectId), idOf(id, 'id'), textOf(scope, 'scope')),
    'claudeScenarios:place': ({ projectId, id, from, to, before }) =>
      scenarios.place(
        root(projectId),
        idOf(id, 'id'),
        textOf(from, 'from'),
        textOf(to, 'to'),
        idOrEmpty(before, 'before'),
      ),
    'claudeScenarios:draft': ({ projectId, draftId, description, scope }) =>
      scenarios.draft(
        root(projectId),
        idOf(draftId, 'draftId'),
        textOf(description, 'description'),
        textOf(scope, 'scope'),
      ),
    'claudeScenarios:cancelDraft': ({ draftId }) =>
      scenarios.author.cancel(idOf(draftId, 'draftId')),
    'claudeScenarios:start': ({ projectId, id, scope, inputs }) =>
      scenarios.start(root(projectId), idOf(id, 'id'), textOf(scope, 'scope'), answersOf(inputs)),
    'claudeScenarios:enqueue': ({ projectId, id, scope, inputs, afterSuccess }) =>
      scenarios.enqueue(
        root(projectId),
        idOf(id, 'id'),
        textOf(scope, 'scope'),
        answersOf(inputs),
        afterSuccess !== false,
      ),
    'claudeScenarios:queue': ({ projectId, action }) =>
      scenarios.queue(root(projectId), queueActionOf(action)),
    'claudeScenarios:schedule': ({ projectId, hour }) =>
      scenarios.schedule(root(projectId), hourOf(hour)),
    'claudeScenarios:unschedule': ({ projectId, scheduleId }) =>
      scenarios.unschedule(root(projectId), idOf(scheduleId, 'scheduleId')),
    'claudeScenarios:control': ({ projectId, runId, action }) =>
      scenarios.control(
        root(projectId),
        idOf(runId, 'runId'),
        assertOneOf(action, ['pause', 'resume', 'stop'] as const, 'action'),
      ),
    'claudeScenarios:carryOn': ({ projectId, runId }) =>
      scenarios.carryOn(root(projectId), idOf(runId, 'runId')),
    'claudeScenarios:answer': ({ projectId, runId, allow, text }) =>
      scenarios.answer(
        root(projectId),
        idOf(runId, 'runId'),
        allow !== false,
        textOf(text, 'text'),
      ),
    'claudeScenarios:tell': ({ projectId, runId, text, images, tokens }) => {
      // Чипы - тем же разбором, что куски сообщения в очередь: окну не верим, а запись
      // прогона уходит на каждый экран.
      const message = parseOutgoing({ text, images, draft: { tokens } })

      return scenarios.tell(
        root(projectId),
        idOf(runId, 'runId'),
        message.text,
        message.images,
        message.draft?.tokens,
      )
    },
    'claudeScenarios:run': ({ projectId, runId }) =>
      scenarios.run(root(projectId), idOf(runId, 'runId')),
    'claudeScenarios:deleteRun': ({ projectId, runId }) =>
      scenarios.deleteRun(root(projectId), idOf(runId, 'runId')),
    'claudeScenarios:starRun': ({ projectId, runId, starred }) =>
      scenarios.starRun(root(projectId), idOf(runId, 'runId'), starred === true),
    'claudeScenarios:log': ({ projectId, runId, key, conversationId, earlier }) => {
      assertString(key, 'key')
      assertString(conversationId, 'conversationId')

      return scenarios.log(
        root(projectId),
        idOf(runId, 'runId'),
        key,
        conversationId,
        earlier === true,
      )
    },
    'claudeScenarios:openTab': ({ projectId, runId }) =>
      scenarios.openTab(root(projectId), runId === null ? null : idOf(runId, 'runId')),
    'claudeScenarios:openChat': ({ projectId, runId }) =>
      scenarios.openChat(root(projectId), idOf(runId, 'runId')),
  }
}
