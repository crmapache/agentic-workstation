import { PANEL_TAB_KEY, PANEL_TAB_KINDS } from '@shared/claude-panel-tabs'
import type { ClaudeTabsInvokeContract } from '@shared/ipc/claude-tabs.contract'

import type { ClaudeService } from '../claude/claude-service'
import type { WorkspaceService } from '../workspace/workspace-service'
import { setPanelFocused } from '../claude/tabs/panel-focus'
import type { InvokeHandlers } from './handle'
import { assertOneOf, assertString } from './validate'
import { projectRootOf } from './workspace-handlers'

type TabChannels = Exclude<keyof ClaudeTabsInvokeContract, `git:${string}`>

/** id вкладки, группы или соседа; null - «в конец». */
const idOrNull = (value: unknown, name: string): string | null => {
  if (value === null) return null

  assertString(value, name)

  return value
}

const idOf = (value: unknown, name: string): string => {
  assertString(value, name)

  return value
}

/**
 * Каналы полосы вкладок разговоров: закрытие и возврат, имя, перестановка, фокус
 * панели. Проект - по id открытой вкладки проекта, остальное - сервис main/claude/tabs.
 */
export const createClaudeTabsHandlers = (
  workspace: WorkspaceService,
  claude: ClaudeService,
): Pick<InvokeHandlers, TabChannels> => ({
  'claude:closeConversation': ({ conversationId, hasDraft }) =>
    claude.tabs.close(idOf(conversationId, 'conversationId'), hasDraft === true),
  'claude:reopenClosed': ({ projectId, closedId }) =>
    claude.tabs.reopen(projectRootOf(workspace, projectId), idOrNull(closedId, 'closedId')),
  'claude:rename': ({ conversationId, title }) => {
    assertString(title, 'title')

    // Длину и вид имени приводит сервис (tabs/tab-names.ts): окно присылает как набрано.
    return claude.tabs.rename(idOf(conversationId, 'conversationId'), title)
  },
  'claude:moveTab': ({ conversationId, beforeId }) =>
    claude.tabs.moveTab(idOf(conversationId, 'conversationId'), idOrNull(beforeId, 'beforeId')),
  'claude:openPanelTab': ({ projectId, kind, key }) => {
    const known = assertOneOf(kind, PANEL_TAB_KINDS, 'kind')
    const usable = typeof key === 'string' && PANEL_TAB_KEY.test(key) ? key : undefined

    // Вкладка прогона - только своего прогона.
    if (known === 'scenarioRun' && !usable) throw new Error('Вкладке прогона нужен id прогона')

    claude.tabs.panels.open(projectRootOf(workspace, projectId), known, usable)

    return claude.getState()
  },
  'claude:closePanelTab': ({ projectId, tabId }) => {
    claude.tabs.panels.close(projectRootOf(workspace, projectId), idOf(tabId, 'tabId'))

    return claude.getState()
  },
  'claude:moveStripUnit': ({ projectId, unitId, beforeId }) => {
    const root = projectRootOf(workspace, projectId)

    claude.tabs.panels.move(root, idOf(unitId, 'unitId'), idOrNull(beforeId, 'beforeId'))

    return claude.getState()
  },
  'claude:setPanelFocus': ({ focused }) => setPanelFocused(focused === true),
})
