import type { CliUpdates } from '../cli-updates'
import type { ProviderId } from '../providers'

type ProviderRequest = { provider: ProviderId }

/**
 * Часть контракта (contract.ts) про обновление CLI провайдеров (ADR 0251): проверка версий и
 * установщик живут в главном процессе, окно рисует плашку и жмёт кнопки. Ответ на действие -
 * все обновления целиком. Правила те же (.claude/rules/ipc-contract.md).
 */
export type CliUpdatesInvokeContract = {
  'cliUpdates:get': { request: void; response: CliUpdates }
  /** Запустить собственный установщик CLI провайдера; идёт в фоне, ход - событием. */
  'cliUpdates:run': { request: ProviderRequest; response: CliUpdates }
  /** Убрать плашку готового или сбоя: версия встала или человек займётся сам. */
  'cliUpdates:dismiss': { request: ProviderRequest; response: CliUpdates }
}

export type CliUpdatesEventContract = {
  /** Обновления стали другими: нашлась версия, идёт установщик, он кончился. */
  'cliUpdates:changed': CliUpdates
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const CLI_UPDATES_CHANNELS = {
  'cliUpdates:get': true,
  'cliUpdates:run': true,
  'cliUpdates:dismiss': true,
} satisfies Record<keyof CliUpdatesInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const CLI_UPDATES_EVENTS = {
  'cliUpdates:changed': true,
} satisfies Record<keyof CliUpdatesEventContract, true>
