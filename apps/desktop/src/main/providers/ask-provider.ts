import type { ProviderId } from '@shared/providers'

import type { ScenarioProvider } from './scenario-provider'
import type { AskOnce, AskOnceResult } from './run-stream/ask-once'

/** Разовый вопрос со схемой ответа: у Claude Code схема обязательна (`--json-schema`). */
export type AskProvider = (
  provider: ProviderId,
  ask: AskOnce & { schema: Record<string, unknown> },
) => Promise<AskOnceResult>

/**
 * Разовый вопрос любому провайдеру служебной работы - askOnce его исполнителя (у Claude Code -
 * `claude -p` на аккаунте панели, её он и оплачивает). Провайдер без исполнителя (Antigravity,
 * ADR 0094) или без CLI - отказ словами, а не исключение: спросивший идёт к следующему.
 */
export const askProviderOf =
  (runners: ReadonlyMap<ProviderId, ScenarioProvider>): AskProvider =>
  (provider, ask) => {
    const askOnce = runners.get(provider)?.askOnce

    return askOnce
      ? askOnce(ask)
      : Promise.resolve({ error: `${provider} does not answer outside its chat.` })
  }
