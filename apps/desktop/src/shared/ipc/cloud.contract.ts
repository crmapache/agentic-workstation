import type { CloudState, CloudKeyOutcome } from '../cloud'

/**
 * Часть контракта (contract.ts) про облако IDE (ADR 0102, 0168, 0208): один аккаунт на трекер и
 * хранилище секретов. Правила - .claude/rules/ipc-contract.md.
 */
export type CloudInvokeContract = {
  'cloud:state': { request: void; response: CloudState }
  /** Ключ аккаунта показывает системное окно главного процесса: окно IDE его не видит. */
  'cloud:copyKey': { request: void; response: CloudState }
  /** Ключ с другого компьютера: книги сольются с его облаком. */
  'cloud:useKey': { request: { key: string }; response: CloudKeyOutcome }
  'cloud:setEnabled': { request: { enabled: boolean }; response: CloudState }
  /** Ключ потерян и вернуть его нечем: новый аккаунт (после «да» в системном окне). */
  'cloud:startOver': { request: void; response: CloudKeyOutcome }
}

export type CloudEventContract = {
  'cloud:changed': CloudState
}

/** Каналы этой части в рантайме: их разворачивает INVOKE_CHANNELS. */
export const CLOUD_CHANNELS = {
  'cloud:state': true,
  'cloud:copyKey': true,
  'cloud:useKey': true,
  'cloud:setEnabled': true,
  'cloud:startOver': true,
} satisfies Record<keyof CloudInvokeContract, true>

/** События этой части: их разворачивает EVENT_CHANNELS. */
export const CLOUD_EVENTS = {
  'cloud:changed': true,
} satisfies Record<keyof CloudEventContract, true>
