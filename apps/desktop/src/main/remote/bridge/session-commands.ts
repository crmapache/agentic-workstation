import type { EffortLevel, PermissionMode, ConversationOptions } from '@shared/claude'
import { EFFORT_LEVELS } from '@shared/claude'
import { MODEL_NAME_PATTERN } from '@shared/claude-prefs'

import type { ClaudeService } from '../../claude/claude-service'
import { restoreCodeBehindFork } from './panel-commands'
import type { CommandScope } from './phone-commands'
import { pageAbove, parsedLines } from './transcript-replay'

type Payload = Record<string, unknown>

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/**
 * Режим своего разговора, выбранный с телефона: только те, что проект выбирает и сам.
 * «Без вопросов» и «авто» решаются за столом (settings/default-mode.ts) - телефон не
 * может включить себе свободу, которую не дала бы и новая вкладка.
 */
const PHONE_MODES: readonly PermissionMode[] = ['default', 'acceptEdits', 'plan']

/** С чем начать разговор, открытый с телефона: только этот разговор, настройки машины - нет. */
export const launchOptions = (launch: Payload): ConversationOptions => {
  const model = text(launch['model'])
  const effort = EFFORT_LEVELS.find((level): level is EffortLevel => level === launch['effort'])
  const mode = PHONE_MODES.find((item) => item === launch['mode'])

  return {
    ...(model && MODEL_NAME_PATTERN.test(model) && !model.startsWith('-') && { model }),
    ...(effort && { effort }),
    ...(mode && { permissionMode: mode }),
  }
}

/** id вкладки, которую родило действие: та, которой не было до него. */
const bornOf = async (
  claude: ClaudeService,
  act: () => Promise<unknown>,
): Promise<string | null> => {
  const before = new Set(claude.getState().conversations.map((meta) => meta.id))

  await act()

  return claude.getState().conversations.find((meta) => !before.has(meta.id))?.id ?? null
}

/** Прошлые разговоры проекта - тем видом, каким их рисует экран истории телефона. */
export const historyMessage = (
  entries: { sessionId: string; title: string; updatedAt: number }[],
) =>
  JSON.stringify({
    type: 'history',
    conversations: entries.map((entry) => ({
      id: entry.sessionId,
      title: entry.title,
      updatedAt: entry.updatedAt,
      messages: 0,
    })),
  })

export const answerHistory = async (scope: CommandScope): Promise<void> => {
  scope.answer(historyMessage(await scope.claude.listHistory(scope.projectPath)))
}

/** Страница выше того, что есть на телефоне, - с диска, а не из журнала. */
export const answerHistoryPage = async (scope: CommandScope, payload: Payload): Promise<void> => {
  const wire = text(payload['sessionId'])
  const conversationId = scope.bridge.conversationOf(wire)

  if (!conversationId) return

  const before = text(payload['before'])
  const page = await pageAbove(scope.claude.runtime(conversationId).meta, before || null)

  scope.answer(
    JSON.stringify({
      type: 'historyPage',
      sessionId: wire,
      entries: parsedLines(page.lines),
      ...(page.cursor && { cursor: page.cursor }),
      ...(before && { before }),
    }),
  )
}

/**
 * Новый разговор, форк или прошлый из истории - во вкладке, которую телефон уже назвал:
 * дальше она для всех зовётся этим именем.
 */
export const openSession = async (
  scope: CommandScope,
  payload: Payload,
): Promise<string | null> => {
  const { claude, bridge, projectPath } = scope
  const wire = text(payload['sessionId'])

  if (!wire || bridge.conversationOf(wire)) return bridge.conversationOf(wire)

  const conversationId = text(payload['conversationId'])
  const parent = bridge.conversationOf(text(payload['parentId']))
  const born = await bornOf(claude, () => {
    if (payload['type'] === 'resumeSession') return claude.openHistory(projectPath, conversationId)
    if (parent) return claude.fork(parent, text(payload['before']) || null)

    return claude.newConversation(projectPath)
  })
  // Прошлый разговор уже стоял во вкладке - открыта она, под своим именем.
  const opened =
    born ??
    claude
      .getState()
      .conversations.find(
        (meta) => meta.projectPath === projectPath && meta.sessionId === conversationId,
      )?.id ??
    null

  if (!opened) return null

  if (born) bridge.alias(born, wire)

  const options = launchOptions(payload)

  if (born && payload['type'] === 'newSession' && Object.keys(options).length > 0) {
    claude.actions.setOptions(born, options)
  }

  // Диалог отката телефона: «в новой вкладке» вместе с кодом - код родителя назад, к сообщению.
  if (born && parent && payload['type'] === 'newSession' && payload['code'] === true) {
    void restoreCodeBehindFork(scope, parent, text(payload['before'])).catch((error: unknown) =>
      console.warn('[remote] код под форком не вернулся:', error),
    )
  }

  return opened
}
