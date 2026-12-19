import { useTranslation } from 'react-i18next'

import type { AccountUsage } from '@shared/account-usage'
import { shownUsage } from '@shared/account-usage'

import { usePanelPrefs, usePanelState, usePanelCapabilities } from '../panel.queries'
import type { MeterChoice } from './MetersScreen.types'
import { meterChoices } from './MetersScreen.utils'

/**
 * Что можно спрятать под полем у текущего аккаунта и его лимиты. Один расчёт на экран Usage
 * meters и на строку Settings: строки без показаний нет вовсе, а экран показывает ровно их.
 * Окна одной модели, выключенные в Settings → Model limits, не предлагаются (ADR 0178).
 */
export const useMeterChoices = (): { choices: MeterChoice[]; usage: AccountUsage | undefined } => {
  const { t } = useTranslation()
  const { modelLimits } = usePanelPrefs()
  const { data: state } = usePanelState()
  const { todayTokens } = usePanelCapabilities()
  const current = state?.accounts.usage[state.accounts.current]
  const usage = current && shownUsage(current, modelLimits)

  return { choices: meterChoices(usage, t, todayTokens), usage }
}
