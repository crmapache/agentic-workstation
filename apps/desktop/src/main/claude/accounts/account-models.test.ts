import { it, vi, expect, describe, afterEach } from 'vitest'

import { askCli } from '../cli/cli-probe'
import { AccountModels } from './account-models'
import type { AccountService } from './account-service'

vi.mock('../cli/cli-probe', () => ({ askCli: vi.fn() }))

afterEach(() => vi.useRealTimers())

describe('каталог перед переездом на аккаунт', () => {
  it('CLI молчит - переезд ждёт не дольше потолка', async () => {
    vi.useFakeTimers()

    const models = new AccountModels({
      accounts: () => ({}) as AccountService,
      // CLI ищется вечно: без потолка переезд висел бы вместе с ним.
      cli: () => new Promise(() => undefined),
      prefs: () => ({}) as never,
      choiceOf: () => null,
    })
    let done = false

    void models.learnBeforeSwitch('a1').then(() => (done = true))
    await vi.advanceTimersByTimeAsync(2999)
    expect(done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toBe(true)
  })

  it('аккаунт не вошёл - каталог не спрашивается', async () => {
    const models = new AccountModels({
      accounts: () =>
        ({
          view: { accounts: [{ id: 'a1', signedIn: false }] },
          drawerFor: () => '/drawer',
        }) as unknown as AccountService,
      cli: () => Promise.resolve({ binary: 'claude', env: {}, features: {} } as never),
      prefs: () => ({}) as never,
      choiceOf: () => null,
    })

    await models.learnBeforeSwitch('a1')

    expect(askCli).not.toHaveBeenCalled()
  })
})
