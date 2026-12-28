import type { TFunction } from 'i18next'

import type { AiChoice } from '@shared/ide-prefs'
import { PASTE_COLLAPSE_MAX, PASTE_COLLAPSE_MIN } from '@shared/ide-prefs'
import type { ProviderInfo } from '@shared/providers'
import { providerEfforts } from '@shared/providers'
import type { UpdateCheck } from '@shared/updates'

import type { ChoiceOption } from '@agentic-workstation/ui/ChoiceField.types'

import { REMINDER_UNIT_MINUTES } from '../settings.constants'
import type { ReminderUnit } from '../settings.types'
import { takesIdeWork } from '../../../lib/provider-choices'

/**
 * Набранное в поле - в порог сворачивания вставки: целое в пределах. Недописанное и
 * нечитаемое - fallback: человек, стерший число, чтобы набрать новое, ещё ничего не попросил.
 */
export const clampPasteCollapse = (typed: string, fallback: number): number => {
  const lines = Number.parseInt(typed, 10)

  if (!Number.isFinite(lines)) return fallback

  return Math.min(PASTE_COLLAPSE_MAX, Math.max(PASTE_COLLAPSE_MIN, lines))
}

/** Уровни усилия модели провайдера: первым - «по умолчанию» (пусто), как решит провайдер. */
export const effortChoices = (
  provider: ProviderInfo | null,
  model: string,
  t: TFunction,
): ChoiceOption[] => [
  { value: '', label: t('settings.aiChain.defaultEffort') },
  ...providerEfforts(provider, model).map((level) => ({
    value: level,
    label: t(`agentPanel.effort.levels.${level}`),
  })),
]

/**
 * Новый запасной: первый провайдер, который возьмёт работу IDE и которого ещё нет в цепочке, -
 * второй тот же провайдер помог бы, только если лимит у модели; нет такого - первый годный.
 */
export const nextFallback = (
  chain: readonly AiChoice[],
  providers: readonly ProviderInfo[],
): AiChoice => {
  const usable = providers.filter(takesIdeWork)
  const fresh = usable.find((one) => !chain.some((choice) => choice.provider === one.id))
  const provider = fresh?.id ?? usable[0]?.id ?? 'claude'

  return { provider, model: '', effort: '' }
}

/**
 * Правка одного звена: другой провайдер - модель и усилие заново (имена у провайдеров свои);
 * другая модель - усилие остаётся, если модель его знает.
 */
export const editChoice = (
  choice: AiChoice,
  patch: Partial<AiChoice>,
  provider: ProviderInfo | null,
): AiChoice => {
  if (patch.provider && patch.provider !== choice.provider) {
    return { provider: patch.provider, model: '', effort: '' }
  }

  const next = { ...choice, ...patch }
  const known = next.effort === '' || providerEfforts(provider, next.model).includes(next.effort)

  return known ? next : { ...next, effort: '' }
}

/** Напоминание минутами - числом и самой крупной единицей, которой оно делится нацело. */
export const reminderParts = (minutes: number): { amount: number; unit: ReminderUnit } => {
  if (minutes > 0 && minutes % REMINDER_UNIT_MINUTES.days === 0) {
    return { amount: minutes / REMINDER_UNIT_MINUTES.days, unit: 'days' }
  }
  if (minutes > 0 && minutes % REMINDER_UNIT_MINUTES.hours === 0) {
    return { amount: minutes / REMINDER_UNIT_MINUTES.hours, unit: 'hours' }
  }

  return { amount: minutes, unit: 'minutes' }
}

/** Число из поля напоминания: целое от нуля; иначе null - поле вернёт прежнее. */
export const reminderAmount = (text: string): number | null => {
  const amount = Number(text.trim())

  return text.trim() !== '' && Number.isInteger(amount) && amount >= 0 ? amount : null
}

/**
 * Строка под установленной версией в Settings → Updates: итог последнего нажатия Check now, пока
 * раздел открыт, а до него - как IDE проверяет сама. Новая версия встаёт своей строкой ниже, тут
 * о ней не повторяем. failed - запрос не дошёл до главного процесса: для человека то же «не
 * достучались».
 */
export const updateCheckNote = (
  t: TFunction,
  check: UpdateCheck | undefined,
  failed: boolean,
): string => {
  if (failed || check?.kind === 'unreachable') return t('settings.updates.unreachable')
  if (check?.kind === 'current') return t('settings.updates.current')

  return t('settings.updates.auto')
}

/** Проекты раздела Attachments: открытые вкладками и закрытые, где стоит замок. */
export const guardRows = (
  projects: readonly { rootPath: string }[],
  guarded: readonly string[],
): string[] => [...new Set([...projects.map(({ rootPath }) => rootPath), ...guarded])]
