import { isProviderId } from '@shared/providers'
import type { CliUpdatesInvokeContract } from '@shared/ipc/cli-updates.contract'

import type { CliUpdatesService } from '../cli-updates/cli-updates-service'
import type { InvokeHandlers } from './handle'

type CliUpdatesChannels = keyof CliUpdatesInvokeContract

/** Провайдер из запроса окна - только из списка: чужое имя установщик не запустит. */
const providerOf = (value: unknown) => {
  if (!isProviderId(value)) throw new Error('Недопустимый провайдер')

  return value
}

/** Каналы обновления CLI провайдеров (ADR 0251): проверка и установщик - в сервисе. */
export const createCliUpdatesHandlers = (
  cliUpdates: CliUpdatesService,
): Pick<InvokeHandlers, CliUpdatesChannels> => ({
  'cliUpdates:get': () => cliUpdates.get(),
  'cliUpdates:run': ({ provider }) => cliUpdates.run(providerOf(provider)),
  'cliUpdates:dismiss': ({ provider }) => cliUpdates.dismiss(providerOf(provider)),
})
