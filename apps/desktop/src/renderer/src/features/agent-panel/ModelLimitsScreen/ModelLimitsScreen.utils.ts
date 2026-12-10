import type { TFunction } from 'i18next'

import type { AccountUsage } from '@shared/account-usage'
import { isModelWindow } from '@shared/account-usage'

import { windowLabel } from '../usage.utils'

/**
 * Подпись выключателя: какие окна одной модели у аккаунта есть сейчас («Week · Fable») - их он и
 * спрячет. Таких окон нет или цифр ещё нет - общими словами.
 */
export const modelLimitsHint = (usage: AccountUsage | undefined, t: TFunction): string => {
  const names = [
    ...new Set(
      (usage?.windows ?? []).filter(isModelWindow).map((window) => windowLabel(window, t)),
    ),
  ]

  return names.length > 0
    ? t('agentPanel.modelLimits.hintNamed', { windows: names.join(', ') })
    : t('agentPanel.modelLimits.hint')
}
