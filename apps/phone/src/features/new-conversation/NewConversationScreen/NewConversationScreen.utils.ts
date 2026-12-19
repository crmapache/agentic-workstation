import type { CommandArgs } from '@agentic-workstation/remote-protocol/commands'
import type { ProviderCaps, ProviderPreset } from '@agentic-workstation/remote-protocol/wire-types'

import { effortsOf } from '../../../lib/options.utils'
import type { NewChoice } from './NewConversationScreen.types'

type NewArgs = CommandArgs<'conversation.new'>

/**
 * Выбор после нажатия пресета: его модель, усилие, режим и быстрый режим. Режим, в котором новый
 * разговор проекта не начнётся (не этого провайдера, bypass под запретом, auto после отказа CLI),
 * не ставится - остаётся прежний, как у кнопки окна: иначе IDE отказала бы весь разговор. Быстрый
 * режим - только у провайдера, который его умеет, и у IDE, которая его называет (ADR 0248).
 */
export const presetChoice = (
  preset: ProviderPreset,
  choice: NewChoice,
  provider: ProviderCaps,
  unavailable: readonly string[] = [],
): NewChoice => {
  const modeOn =
    provider.permissionModes.includes(preset.mode) && !unavailable.includes(preset.mode)

  return {
    model: preset.model,
    effort: preset.effort,
    mode: modeOn ? preset.mode : choice.mode,
    fast: provider.fastMode !== false && preset.fast !== undefined ? preset.fast : null,
  }
}

/**
 * Выбор с другой моделью: уровень усилия, которого у неё нет, снимается к «как в IDE». Быстрый
 * режим принадлежит пресету и своего поля на экране не имеет: модель руками - он снова «как в IDE».
 */
export const withModel = (provider: ProviderCaps, choice: NewChoice, model: string): NewChoice => ({
  ...choice,
  model,
  effort: choice.effort && !effortsOf(provider, model).includes(choice.effort) ? '' : choice.effort,
  fast: null,
})

/** Выбор с другим усилием: быстрый режим пресета уходит с ним, как с моделью. */
export const withEffort = (choice: NewChoice, effort: string): NewChoice => ({
  ...choice,
  effort,
  fast: null,
})

/** Команда нового разговора: «как в IDE» не шлётся, «по умолчанию» пресета уходит null. */
export const newConversationArgs = (
  projectKey: string,
  provider: string,
  choice: NewChoice,
): NewArgs => ({
  projectKey,
  provider,
  ...(choice.model !== '' && { model: choice.model }),
  ...(choice.effort !== '' && {
    effort: choice.effort as NonNullable<NewArgs['effort']> | null,
  }),
  ...(choice.mode && { permissionMode: choice.mode as NonNullable<NewArgs['permissionMode']> }),
  ...(choice.fast !== null && { fast: choice.fast }),
})
