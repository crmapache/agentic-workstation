import type { TFunction } from 'i18next'

import { failureCodeOf } from '@shared/cli-updates'

/**
 * Что сказать о сбое обновления CLI (ADR 0251): причина кодом главного процесса - словами окна,
 * иначе - последняя строка самого установщика, как он её написал.
 */
export const failureText = (line: string, t: TFunction): string => {
  const code = failureCodeOf(line)

  return code ? t(`agentPanel.cliUpdate.failures.${code}`) : line
}
