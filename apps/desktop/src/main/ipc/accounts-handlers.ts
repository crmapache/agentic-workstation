import type { ClaudeService } from '../claude/claude-service'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'

type AccountChannels = Extract<keyof InvokeHandlers, `accounts:${string}`>

/** Каналы аккаунтов Claude: проверить вход, позвать AccountService, вернуть состояние. */
export const createAccountsHandlers = (
  claude: ClaudeService,
): Pick<InvokeHandlers, AccountChannels> => {
  const { accounts } = claude
  const state = () => claude.getState()

  return {
    'accounts:refresh': () => claude.refreshAccounts(),
    'accounts:import': ({ sourceId }) => {
      assertString(sourceId, 'sourceId')
      accounts.import(sourceId)

      return state()
    },
  }
}
