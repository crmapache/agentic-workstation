import { it, vi, expect, describe } from 'vitest'

import type { ClaudeService } from '../claude/claude-service'
import { accountsPort } from './remote-setup'

describe('аккаунты Claude с телефона', () => {
  it('обновление и выбор - те же действия службы, что у окна', async () => {
    const claude = {
      refreshAccounts: vi.fn(() => Promise.resolve({})),
      selectAccount: vi.fn(() => Promise.resolve({})),
    }
    const port = accountsPort(claude as unknown as ClaudeService)

    await port.refreshStatus()
    port.use('a1')

    expect(claude.refreshAccounts).toHaveBeenCalledTimes(1)
    expect(claude.selectAccount).toHaveBeenCalledWith('a1')
  })
})
