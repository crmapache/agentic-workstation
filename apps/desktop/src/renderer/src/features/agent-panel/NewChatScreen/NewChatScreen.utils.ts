import type { TFunction } from 'i18next'

import type { Conversation } from '@shared/conversation'
import { effortLevelOf, PERMISSION_MODES } from '@shared/conversation'
import type { PanelPrefs } from '@shared/panel-prefs'

import type { PickableModel } from '../models.types'
import { modelLabel } from '../models.utils'
import { FAST_ON, FAST_OFF } from './NewChatScreen.constants'
import type { NewChatField } from './NewChatScreen.types'

/**
 * Идёт ли поле за выбранной вкладкой, когда не закреплено. Быстрый режим - нет (ADR 0248): он
 * платный, и без закреплённого новая вкладка его просто не просит - решают настройки CLI.
 */
export const followsLastPick = (field: NewChatField): boolean => field !== 'fast'

/** Чему равно поле вкладки словами: модель, усилие, режим или быстрый режим; null - «как в CLI». */
export const fieldWord = (
  field: NewChatField,
  value: string | null,
  models: readonly PickableModel[],
  t: TFunction,
): string => {
  if (field === 'model') return value ? modelLabel(value, models) : t('agentPanel.model.default')

  if (field === 'fast') {
    if (value === FAST_ON) return t('agentPanel.newChats.fast.on')
    if (value === FAST_OFF) return t('agentPanel.newChats.fast.off')

    return t('agentPanel.newChats.fast.asCli')
  }

  if (field === 'effort') {
    const level = effortLevelOf(value)

    return level ? t(`agentPanel.effort.levels.${level}`) : t('agentPanel.effort.default')
  }

  return t(
    `agentPanel.modes.labels.${PERMISSION_MODES.find((mode) => mode === value) ?? 'default'}`,
  )
}

/** Значение строки справа: закреплённое словами, иначе «как выбрано в последний раз». */
export const rowHint = (
  field: NewChatField,
  pinned: string | null,
  models: readonly PickableModel[],
  t: TFunction,
): string =>
  pinned === null && followsLastPick(field)
    ? t('agentPanel.newChats.lastUsed')
    : fieldWord(field, pinned, models, t)

/**
 * Закреплённое значение поля; null - «как выбрано в последний раз», у быстрого режима - «не
 * просить».
 */
export const pinnedValue = (prefs: PanelPrefs, field: NewChatField): string | null => {
  if (field === 'model') return prefs.newTabModel
  if (field === 'effort') return prefs.newTabEffort
  if (field === 'fast')
    return prefs.newTabFast === null ? null : prefs.newTabFast ? FAST_ON : FAST_OFF

  return prefs.newTabMode
}

/**
 * Последний выбор - то, что у выбранной вкладки проекта: от неё новая и унаследует.
 * Без вкладки - режим «спрашивать», модель и усилие «как в CLI».
 */
export const lastPick = (conversation: Conversation | null, field: NewChatField): string | null => {
  if (field === 'model') return conversation?.model ?? null
  if (field === 'effort') return conversation?.effort ?? null
  // Быстрый режим за вкладкой не идёт (followsLastPick): «последнего выбора» у него нет.
  if (field === 'fast') return null

  return conversation?.permissionMode ?? 'default'
}
