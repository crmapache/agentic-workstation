import { it, expect, describe } from 'vitest'

import type { AccountUsage } from './account-usage'
import { shownUsage, isModelWindow } from './account-usage'

const USAGE: AccountUsage = {
  windows: [
    { group: 'session', model: '', percent: 3, resetsAt: 1_000, severity: 'normal' },
    { group: 'weekly', model: '', percent: 20, resetsAt: 2_000, severity: 'normal' },
    { group: 'weekly', model: 'Fable', percent: 0, resetsAt: 2_000, severity: 'normal' },
  ],
  extra: null,
  fetchedAt: 500,
}

describe('лимиты одной модели', () => {
  it('окно одной модели - то, у которого названа модель', () => {
    expect(USAGE.windows.map(isModelWindow)).toEqual([false, false, true])
  })

  it('выключатель прячет только окна одной модели, лимиты тарифа и цифры остаются', () => {
    expect(shownUsage(USAGE, false)).toEqual({
      ...USAGE,
      windows: USAGE.windows.filter((window) => window.model === ''),
    })
    expect(shownUsage(USAGE, true)).toBe(USAGE)
    // Сами цифры аккаунта не меняются: выключатель прячет строки, а не данные.
    expect(USAGE.windows).toHaveLength(3)
  })
})
