import type { EngineAccounts } from '../../scenarios/engine/engine-core'

/**
 * Аккаунтов нет или вход один (открытые модели - ключи подключений, а не вход; Kimi - один вход
 * своей папки IDE): прогон идёт на одном «аккаунте» без имени и сменить его нечему. Эти
 * провайдеры о лимите в потоке не говорят - упавший на лимите ход для движка обычный сбой.
 */
export const SINGLE_ACCOUNT: EngineAccounts = {
  current: () => '',
  label: () => '',
  refusedUntil: () => null,
  same: (left, right) => left === right,
  noteRefused: () => undefined,
}
