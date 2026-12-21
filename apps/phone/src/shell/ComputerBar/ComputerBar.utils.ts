import type { TFunction } from 'i18next'

import type { ComputerWire } from '@agentic-workstation/remote-protocol/desk-wire-types'

/**
 * Чья работа на экране - словами: провайдер и проект, как в капсуле Mac (ADR 0253). Проект пуст -
 * работа дома IDE или процесс не назвался.
 */
export const computerWho = (t: TFunction, computer: ComputerWire): string => {
  const who = computer.provider
    ? t(`push.providers.${computer.provider}`, { defaultValue: computer.provider })
    : t('computer.someone')

  return computer.project
    ? t('computer.usingIn', { who, project: computer.project })
    : t('computer.using', { who })
}
