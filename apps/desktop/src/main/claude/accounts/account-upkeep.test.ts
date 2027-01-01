import { it, vi, expect, describe, beforeEach } from 'vitest'

import type { AccountService } from './account-service'
import type { StoredAccount } from './account-store'
import { AccountUpkeep } from './account-upkeep'
import type { AccountIdentity } from './identity-probe'
import { probeIdentity } from './identity-probe'
import { loginStamp } from './login-stamp'

vi.mock('./login-stamp', () => ({ loginStamp: vi.fn() }))
vi.mock('./identity-probe', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  probeIdentity: vi.fn(),
}))

const WORK: StoredAccount = {
  id: '00000000000000aa',
  drawer: '/d/s-1',
  alias: 'Work',
  email: 'me@team.io',
  orgUuid: 'team',
  plan: 'team',
  addedAt: 1,
  seal: 'old',
  external: false,
}
const who = (email: string, orgUuid: string): AccountIdentity => ({
  email,
  orgUuid,
  accountUuid: '',
})

const setup = (signingIn: string | null = null) => {
  const calls = {
    seal: vi.fn(),
    refile: vi.fn(() => Promise.resolve()),
    part: vi.fn(() => Promise.resolve(true)),
  }
  const accounts = { records: () => [WORK], view: { signingIn, accounts: [] }, ...calls }
  const upkeep = new AccountUpkeep({
    accounts: () => accounts as unknown as AccountService,
    cli: () => Promise.resolve({ binary: '/bin/claude', env: {} } as never),
    dir: () => '/d',
    gently: async (change) => void (await change()),
    onChange: () => undefined,
  })

  return { upkeep, ...calls }
}

describe('вход под строкой - раз в минуту', () => {
  beforeEach(() => {
    vi.mocked(loginStamp).mockReset().mockResolvedValue('new')
    vi.mocked(probeIdentity).mockReset()
  })

  it('отметка прежняя или входа нет - CLI не спрашивают', async () => {
    const { upkeep } = setup()

    vi.mocked(loginStamp).mockResolvedValueOnce('old').mockResolvedValueOnce('')
    await upkeep.watch()
    await upkeep.watch()

    expect(probeIdentity).not.toHaveBeenCalled()
  })

  it('токен обновился, аккаунт тот же - новая отметка запоминается', async () => {
    const { upkeep, seal, part } = setup()

    vi.mocked(probeIdentity).mockResolvedValue(who('me@team.io', 'team'))
    await upkeep.watch()

    expect(seal).toHaveBeenCalledWith(WORK.id, 'new')
    expect(part).not.toHaveBeenCalled()
  })

  it('вход чужой - строка разводится, а не переписывается, и человек узнаёт', async () => {
    const { upkeep, refile, part } = setup()
    const stranger = who('me@client.io', 'client')
    const told = vi.fn()

    vi.mocked(probeIdentity).mockResolvedValue(stranger)
    await upkeep.watch()

    expect(part).toHaveBeenCalledWith(WORK.id, stranger, 'new')
    expect(refile).not.toHaveBeenCalled()

    // Уведомления поднялись позже: о найденной раньше подмене они всё равно говорят.
    upkeep.onReplaced(told)
    expect(told).toHaveBeenCalledWith({ name: 'Work', email: 'me@client.io' })
  })

  it('хранилище не ответило - спросить не раньше чем через десять минут', async () => {
    const { upkeep } = setup()

    vi.mocked(probeIdentity).mockResolvedValue(null)
    await upkeep.watch()
    await upkeep.watch()

    expect(probeIdentity).toHaveBeenCalledTimes(1)
  })

  it('идёт вход в Терминале - хранилища не трогаются', async () => {
    const { upkeep } = setup('00000000000000aa')

    await upkeep.watch()

    expect(loginStamp).not.toHaveBeenCalled()
  })
})
