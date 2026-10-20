import { shell } from 'electron'

import type { ClaudeService } from '../claude/claude-service'
import type { RemoteService } from '../remote/remote-service'
import type { SearchService } from '../search/search-service'
import type { UpdateService } from '../updates/update-service'
import { RELEASE_PAGE_URL } from '../updates/update.constants'
import type { ScenarioService } from '../claude/scenario/scenario-service'
import type { SearchDesk } from '../claude/search/search-desk'
import { createAccountsHandlers } from './accounts-handlers'
import { createFeedbackHandlers } from './claude-feedback-handlers'
import { createClaudeHandlers } from './claude-handlers'
import { createClaudePanelHandlers } from './claude-panel-handlers'
import { createClaudeScenariosHandlers } from './claude-scenarios-handlers'
import { createClaudeSearchHandlers } from './claude-search-handlers'
import { createClaudeSettingsHandlers } from './claude-settings-handlers'
import { createClaudeStatsHandlers } from './claude-stats-handlers'
import { createClaudeToolsHandlers } from './claude-tools-handlers'
import { createComposerHandlers } from './composer-handlers'
import { createFsHandlers } from './fs-handlers'
import { createGitHandlers } from './git-handlers'
import type { InvokeHandlers } from './handle'
import { createRemoteHandlers } from './remote-handlers'
import { createSearchHandlers } from './search-handlers'
import { createWorkspaceHandlers } from './workspace-handlers'
import type { HandlerContext } from './workspace-handlers'

type Services = HandlerContext & {
  updates: UpdateService
  search: SearchService
  claude: ClaudeService
  remote: RemoteService
  /** Поиск по разговорам панели Claude Code - своим модулем, мимо сервиса разговоров. */
  conversationSearch: SearchDesk
  /** Сценарии панели Claude Code: полки, прогоны, очередь, расписание (main/claude/scenario). */
  scenarios: ScenarioService
}

/**
 * Связка каналов контракта с сервисами, по областям. Обработчик только разбирает
 * запрос и зовёт сервис: логика живёт в сервисах и модулях, не здесь.
 */
export const createInvokeHandlers = (services: Services): InvokeHandlers => {
  const { workspace, updates, search, claude } = services

  return {
    ...createWorkspaceHandlers(services),
    ...createGitHandlers(workspace),
    ...createSearchHandlers(workspace, search),
    ...createFsHandlers(workspace, search),
    ...createClaudeHandlers(workspace, claude),
    ...createClaudeToolsHandlers(workspace, claude),
    ...createComposerHandlers(workspace, claude, services.getWindow),
    ...createAccountsHandlers(claude),
    ...createClaudePanelHandlers(claude),
    ...createClaudeSettingsHandlers(workspace, claude),
    ...createClaudeStatsHandlers(workspace, claude),
    ...createFeedbackHandlers(claude, services.getWindow),
    ...createRemoteHandlers(services.remote),
    ...createClaudeSearchHandlers(workspace, services.conversationSearch),
    ...createClaudeScenariosHandlers(workspace, services.scenarios),

    'updates:getStatus': () => updates.getStatus(),
    'updates:install': () => updates.install(),
    'updates:dismiss': () => updates.dismiss(),
    'updates:openReleasePage': () => shell.openExternal(RELEASE_PAGE_URL),
  }
}
