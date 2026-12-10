import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { UsageWindow, AccountUsage } from '@shared/account-usage'

import { modelLimitsHint } from './ModelLimitsScreen.utils'

/** Ключ и значения подстановки строкой: видно и какой текст взят, и что в него подставлено. */
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction

const window = (group: string, model = ''): UsageWindow => ({
  group,
  model,
  percent: 10,
  resetsAt: null,
  severity: '',
})

const usage = (windows: UsageWindow[]): AccountUsage => ({ windows, extra: null, fetchedAt: 0 })

describe('экран Model limits', () => {
  it('подпись называет окна одной модели, которые сейчас есть у аккаунта', () => {
    const hint = modelLimitsHint(
      usage([window('session'), window('weekly'), window('weekly', 'Fable')]),
      t,
    )

    expect(hint).toBe(
      `agentPanel.modelLimits.hintNamed ${JSON.stringify({
        windows: `agentPanel.usage.weeklyModel ${JSON.stringify({ model: 'Fable' })}`,
      })}`,
    )
  })

  it('окон одной модели нет или цифр ещё нет - общими словами', () => {
    expect(modelLimitsHint(usage([window('session'), window('weekly')]), t)).toBe(
      'agentPanel.modelLimits.hint',
    )
    expect(modelLimitsHint(undefined, t)).toBe('agentPanel.modelLimits.hint')
  })
})
