import type { MouseEvent } from 'react'

import type { ProviderId, ProviderInfo } from '@shared/providers'
import { PROVIDER_IDS } from '@shared/providers'

import { PROVIDER_VIEW_OF } from './layout.constants'
import type { ProviderViewId } from './layout.types'

/** Провайдера нет на этой машине. Список ещё не пришёл - считается, что есть. */
export const isMissing = (
  providers: readonly Pick<ProviderInfo, 'id' | 'available'>[],
  id: ProviderId,
): boolean => providers.find((one) => one.id === id)?.available === false

/**
 * Провайдер, чья панель открыта сбоку: работа идёт в новый чат к нему, без выбора (ADR 0271).
 * viewId - вид открытой панели, null - панель закрыта. Кнопка панели, спрятанная с полосы, не
 * мешает: панель на экране, и человек видит, куда уйдёт. Закрыта или её провайдер не
 * установлен - null, выбирает человек.
 */
export const openedProvider = (
  viewId: ProviderViewId | null,
  providers: readonly Pick<ProviderInfo, 'id' | 'available'>[],
): ProviderId | null => {
  const id = PROVIDER_IDS.find((one) => PROVIDER_VIEW_OF[one] === viewId)

  return id && !isMissing(providers, id) ? id : null
}

/**
 * Нажатие кнопки «в чат»: есть открытая панель (opened) - сразу туда, нет - открыть меню с
 * выбором (menu - связка из usePopover). Второе нажатие двойного щелчка не считается: меню его
 * гасило само, а здесь оно завело бы второй такой же чат.
 */
export const chatTriggerProps = <MenuTrigger extends object>(
  opened: ProviderId | null,
  menu: MenuTrigger,
  start: (provider: ProviderId) => void,
): MenuTrigger | { onClick: (event: MouseEvent) => void } =>
  opened
    ? {
        onClick: (event) => {
          if (event.detail <= 1) start(opened)
        },
      }
    : menu
