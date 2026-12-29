import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { SharedKey } from '@shared/sharing'

import { keyFacts, accountName, tokensLabel } from './SharingPane.utils'

const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${Object.values(values).join(' ')}` : key) as unknown as TFunction

const key: SharedKey = {
  id: 'k',
  provider: 'codex',
  accountId: '',
  label: 'Dima',
  createdAt: 0,
  expiresAt: null,
  dailyTokens: null,
  state: 'waiting',
  replaced: false,
  guest: null,
  lastSeenAt: null,
  today: { turns: 0, tokens: 0 },
  total: { turns: 0, tokens: 0 },
}

describe('строка выданного ключа', () => {
  it('пока ключ не вставили - только аккаунт', () => {
    expect(keyFacts(t, key, 'max@example.com')).toBe('max@example.com')
  })

  it('дальше - компьютер, расход дня и потолок', () => {
    const used = {
      ...key,
      guest: { label: 'Dima PC', since: 0 },
      today: { turns: 3, tokens: 12_400 },
      dailyTokens: 1_000_000,
    }

    expect(keyFacts(t, used, 'Codex')).toBe(
      'Codex · Dima PC · sharing.keys.today 3 12.4K · sharing.keys.limit 1M',
    )
  })

  it('токены без ответов, всего, срок и последний раз; чужой в аккаунте - вместо фактов', () => {
    const at = new Date(2026, 11, 29, 12).getTime()
    const used = {
      ...key,
      state: 'offline' as const,
      expiresAt: at,
      lastSeenAt: at,
      today: { turns: 0, tokens: 900 },
      total: { turns: 4, tokens: 5000 },
    }

    expect(keyFacts(t, used, 'Codex')).toBe(
      'Codex · sharing.keys.todayTokens 900 · sharing.keys.total 5K · sharing.keys.until Dec 29 · sharing.keys.seen Dec 29',
    )
    expect(keyFacts(t, { ...used, replaced: true }, 'Codex')).toBe('sharing.keys.replaced')
  })

  it('аккаунт без имени и забытый аккаунт называются словами', () => {
    const offers = [{ provider: 'codex' as const, accountId: '', name: '', plan: '' }]

    expect(accountName(t, offers, key)).toBe('sharing.defaultAccount')
    expect(accountName(t, offers, { provider: 'codex', accountId: 'x' })).toBe(
      'sharing.goneAccount',
    )
    expect(tokensLabel(200_000)).toBe('200K')
  })
})
