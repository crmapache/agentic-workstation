import type { TFunction } from 'i18next'

import type { Conversation, ConversationOptions } from '@shared/conversation'
import { isFastModeChecked } from '@shared/fast-mode'
import type { SetupPreset } from '@shared/panel-prefs'

import type { PickableModel } from './models.types'
import { modelLabel } from './models.utils'
import { SETUP_SEPARATOR } from './ComposerStatus/ComposerStatus.constants'

/** Что пресет сравнивает и меняет у разговора. */
type Setup = Pick<Conversation, 'model' | 'effort' | 'permissionMode' | 'fastMode' | 'fastReport'>

/**
 * Чего пресет сейчас не попросит: режим недоступен (запрещён настройками, CLI уже отказал);
 * быстрый режим - у провайдера его нет или пресет просит его у модели, которая его не умеет.
 */
export type PresetLimits = { modeOff: boolean; fastOff: boolean }

/**
 * Что пресет меняет у разговора - только то, что отличается: лишний запрос модели CLI сбросил
 * бы слежку за ней. Чего сейчас не попросить (PresetLimits), то остаётся, как было, а модель и
 * усилие встают. Быстрый режим сравнивается с показанным: включённый настройками CLI пресет
 * без него выключает (ADR 0248). null - менять нечего.
 */
export const presetOptions = (
  preset: SetupPreset,
  setup: Setup,
  limits: PresetLimits,
): ConversationOptions | null => {
  const fastNow = isFastModeChecked(setup.fastMode, setup.fastReport)
  const options: ConversationOptions = {
    ...(preset.model !== setup.model && { model: preset.model }),
    ...(preset.effort !== setup.effort && { effort: preset.effort }),
    ...(preset.mode !== setup.permissionMode && !limits.modeOff && { permissionMode: preset.mode }),
    ...(preset.fast !== fastNow && !limits.fastOff && { fastMode: preset.fast }),
  }

  return Object.keys(options).length > 0 ? options : null
}

/**
 * Пресеты под новое число кнопок: недостающие - с того, что стоит у вкладки сейчас (настроил
 * вкладку - сделал из неё кнопку), имя - номером. Лишние не выбрасываются: убрал кнопку и вернул -
 * пресет тот же.
 */
export const presetsFor = (
  presets: readonly SetupPreset[],
  count: number,
  setup: Setup | null,
  nameOf: (number: number) => string,
): SetupPreset[] => [
  ...presets,
  ...Array.from({ length: Math.max(0, count - presets.length) }, (_, index) => ({
    name: nameOf(presets.length + index + 1),
    model: setup?.model ?? null,
    effort: setup?.effort ?? null,
    mode: setup?.permissionMode ?? 'default',
    fast: setup ? isFastModeChecked(setup.fastMode, setup.fastReport) : false,
  })),
]

/** Пресеты с заменой одного по номеру: экран пресета правит его поле за полем. */
export const withPreset = (
  presets: readonly SetupPreset[],
  index: number,
  patch: Partial<SetupPreset>,
): SetupPreset[] => presets.map((preset, at) => (at === index ? { ...preset, ...patch } : preset))

/**
 * Что пресет ставит словами: «Opus 5.5 · High effort · Bypass permissions» - в подсказке
 * кнопки; short - «Opus 5.5 · High · Bypass», как на индикаторе, - справа от строки Settings.
 * «По умолчанию» называется с тем, что по умолчанию: два «Default» подряд не различить.
 * Быстрый режим - последним словом «Fast», только когда пресет его просит.
 */
export const presetSummary = (
  preset: SetupPreset,
  models: readonly PickableModel[],
  t: TFunction,
  short = false,
): string => {
  const model = preset.model
    ? modelLabel(preset.model, models)
    : t('agentPanel.status.defaultModel')
  const level = preset.effort && t(`agentPanel.effort.levels.${preset.effort}`)
  const effortInFull = level ? t('agentPanel.status.effortValue', { value: level }) : ''
  const effort = (short ? level : effortInFull) || t('agentPanel.effort.default')
  const mode = short
    ? t(`agentPanel.modes.short.${preset.mode}`)
    : t(`agentPanel.modes.labels.${preset.mode}`)

  const fast = preset.fast ? [t('agentPanel.fast.short')] : []

  return [model, effort, mode, ...fast].join(SETUP_SEPARATOR)
}
