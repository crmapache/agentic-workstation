import { it, vi, expect, describe } from 'vitest'

import { ClaudeService } from './claude-service'

/** Служба без процессов и диска: только то, что трогают обновление и выбор аккаунта. */
const fakeService = (current: string) => {
  const order: string[] = []
  const service = {
    order,
    selecting: 0,
    accounts: {
      current,
      refresh: vi.fn(() => {
        order.push('refresh')

        return Promise.resolve()
      }),
      select: vi.fn((id: string) => {
        order.push(`select:${id}`)
        // Как AccountService.select: сигнал о смене - только если аккаунт правда другой.
        if (id !== service.accounts.current) service.panel.accountChanged()
      }),
    },
    panel: {
      accountChanged: vi.fn(() => order.push('changed')),
      upkeep: { run: vi.fn(() => order.push('upkeep')) },
      accountModels: {
        learnAll: vi.fn(() => order.push('catalogs')),
        learnBeforeSwitch: vi.fn((id: string) => {
          order.push(`catalog:${id}`)

          return Promise.resolve()
        }),
      },
    },
    getState: () => ({}),
  }

  return service
}

describe('аккаунты Claude у службы', () => {
  it('выбор другого аккаунта: каталог до переезда, сигнал о смене - один раз', async () => {
    const service = fakeService('a1')

    await ClaudeService.prototype.selectAccount.call(service as never, 'a2')

    expect(service.order).toEqual(['catalog:a2', 'select:a2', 'changed'])
  })

  it('выбор текущего тоже переводит вкладки - сигнал один', async () => {
    const service = fakeService('a1')

    await ClaudeService.prototype.selectAccount.call(service as never, 'a1')

    expect(service.panel.accountChanged).toHaveBeenCalledTimes(1)
  })

  it('два выбора подряд: побеждает последний, даже если каталог первого спрашивался дольше', async () => {
    const service = fakeService('a1')
    let slow = () => undefined as void

    service.panel.accountModels.learnBeforeSwitch.mockImplementationOnce(
      () => new Promise<void>((resolve) => (slow = resolve)),
    )

    const first = ClaudeService.prototype.selectAccount.call(service as never, 'a2')

    await ClaudeService.prototype.selectAccount.call(service as never, 'a3')
    slow()
    await first

    expect(service.accounts.select.mock.calls).toEqual([['a3']])
  })

  it('обновление: сначала вход, потом обслуживание и каталоги в фоне', async () => {
    const service = fakeService('a1')

    await ClaudeService.prototype.refreshAccounts.call(service as never)

    expect(service.order).toEqual(['refresh', 'upkeep', 'catalogs'])
  })
})
