import type { TFunction } from 'i18next'

import type { PermissionMode } from '@shared/claude'
import { EFFORT_LEVELS, PERMISSION_MODES } from '@shared/claude'
import type { ScenarioProblem } from '@shared/claude-scenario-rules'
import { cardRuns, passesOf, SCENARIO_NAME } from '@shared/claude-scenario-rules'
import type { Scenario, ScenarioStage } from '@shared/claude-scenarios'

import { MODE_ICONS, MODE_TONES } from '../ComposerStatus/ComposerStatus.constants'
import type { ModeTone } from '../ComposerStatus/ComposerStatus.types'
import {
  PER_ITEM,
  RUN_COUNTS,
  RETRY_COUNTS,
  SCENARIO_MODES,
  LEGACY_DEFAULT_MODE,
} from './ScenarioEditor.constants'
import type { PickerOption, RunsOnFallback } from './ScenarioEditor.types'

/** Как промпт пишет вопрос сценария: `{{name}}`. */
export const inputMention = (name: string): string => `{{${name}}}`

/** Как промпт пишет слот или пункт списка: `[[name]]`. */
export const slotMention = (name: string): string => `[[${name}]]`

/** Имя набрано, но не годится: пустое не ругаем под полем - о нём скажет список находок. */
export const isBadName = (name: string): boolean => name.length > 0 && !SCENARIO_NAME.test(name)

/** Подзаголовок шапки: полка, этапы и карточки (все проходы), у несохранённого - пометка. */
export const editorSubtitle = (t: TFunction, draft: Scenario, fresh: boolean): string =>
  [
    fresh ? t('claudeCode.scenarios.editor.unsaved') : '',
    draft.scope === 'project'
      ? t('claudeCode.scenarios.editor.inRepository')
      : t('claudeCode.scenarios.editor.everyProject'),
    t('claudeCode.scenarios.editor.stages', { count: draft.stages.length }),
    t('claudeCode.scenarios.editor.cards', { count: cardRuns(draft) }),
  ]
    .filter(Boolean)
    .join(' · ')

/**
 * Как ходит этап - словами: коротко под именем в оглавлении, полнее над этапом. Один проход
 * ничего не говорит: так ходит почти каждый этап, и слово при каждом было бы шумом.
 */
export const stageNote = (t: TFunction, stage: ScenarioStage, short: boolean): string => {
  const count = passesOf(stage)

  if (stage.each)
    return short
      ? t('claudeCode.scenarios.editor.outline.perItem')
      : t('claudeCode.scenarios.editor.stage.perItem')
  if (count < 2) return ''
  if (stage.untilDone)
    return short
      ? t('claudeCode.scenarios.editor.outline.roundsUntil', { count })
      : t('claudeCode.scenarios.editor.stage.goesRoundUntil', { count })

  return short
    ? t('claudeCode.scenarios.editor.outline.rounds', { count })
    : t('claudeCode.scenarios.editor.stage.goesRound', { count })
}

/** Пустое имя - своими словами: «"" is not a name» читается как поломка редактора. */
const unnamedKey = (problem: ScenarioProblem) => {
  if (problem.name !== '') return null
  if (problem.kind === 'badInputName') return 'unnamedInput' as const
  if (problem.kind === 'badSlotName') return 'unnamedSlot' as const
  if (problem.kind === 'badItemName') return 'unnamedItem' as const

  return null
}

/** Находка словами, с именем карточки или этапа: голое «unknownInput» не сказало бы ничего. */
export const problemWords = (t: TFunction, draft: Scenario, problem: ScenarioProblem): string => {
  const card = draft.stages.flatMap((stage) => stage.cards).find((one) => one.id === problem.cardId)
  const stage = draft.stages.find((one) => one.id === problem.stageId)
  const name = problem.name ?? ''
  const values = {
    card: card?.title.trim() || t('claudeCode.scenarios.editor.untitledCard'),
    stage: stage?.title.trim() || t('claudeCode.scenarios.editor.untitledStage'),
    name,
    input: inputMention(name),
    slot: slotMention(name),
  }

  return t(`claudeCode.scenarios.editor.problems.${unnamedKey(problem) ?? problem.kind}`, values)
}

/** RUNS: от «1 time» до потолка и последним - «once per item of a list». */
export const runOptions = (t: TFunction): PickerOption[] => [
  ...RUN_COUNTS.map((count) => ({
    id: String(count),
    label: t('claudeCode.scenarios.editor.stage.times', { count }),
  })),
  { id: PER_ITEM, label: t('claudeCode.scenarios.editor.stage.perItem') },
]

const retryLabel = (t: TFunction, count: number): string => {
  if (count === 0) return t('claudeCode.scenarios.editor.head.never')
  if (count === 1) return t('claudeCode.scenarios.editor.head.once')
  if (count === 2) return t('claudeCode.scenarios.editor.head.twice')

  return t('claudeCode.scenarios.editor.head.times', { count })
}

/** SEND BACK: Never, Once, Twice, 3 times… до потолка возвратов. */
export const retryOptions = (t: TFunction): PickerOption[] =>
  RETRY_COUNTS.map((count) => ({ id: String(count), label: retryLabel(t, count) }))

/** Пункт «пусто» у модели, усилия и режима: как новая вкладка или как голова. */
export const fallbackOption = (t: TFunction, fallback: RunsOnFallback): PickerOption =>
  fallback === 'head'
    ? {
        id: '',
        label: t('claudeCode.scenarios.editor.card.sameAsHead'),
        description: t('claudeCode.scenarios.editor.card.sameAsHeadHint'),
      }
    : {
        id: '',
        label: t('claudeCode.scenarios.editor.head.asNewTab'),
        description: t('claudeCode.scenarios.editor.head.asNewTabHint'),
      }

/** EFFORT: «пусто» и уровни CLI с теми же словами, что в меню под полем ввода. */
export const effortOptions = (t: TFunction, fallback: PickerOption): PickerOption[] => [
  fallback,
  ...EFFORT_LEVELS.map((level) => ({
    id: level,
    label: t(`claudeCode.effort.levels.${level}`),
    description: t(`claudeCode.effort.hints.${level}`),
  })),
]

const isMode = (value: string): value is PermissionMode =>
  PERMISSION_MODES.some((mode) => mode === value)

/**
 * Режим, каким его показывает селектор: старое `manual` - это default, а пустой режим у головы
 * (файл без поля) движок и так читает как default.
 */
export const shownMode = (value: string, fallback: RunsOnFallback): string => {
  if (value === LEGACY_DEFAULT_MODE) return 'default'

  return value === '' && fallback === 'newTab' ? 'default' : value
}

/**
 * MODE: четыре режима сценария, у карточки первым - «как голова». Режим из файла, которого
 * меню не предлагает (auto), остаётся своим пунктом: открыть форму не должно молча менять,
 * с каким доверием идут карточки.
 */
export const modeOptions = (
  t: TFunction,
  fallback: PickerOption | null,
  value: string,
): PickerOption[] => {
  const modes =
    isMode(value) && !SCENARIO_MODES.includes(value) ? [...SCENARIO_MODES, value] : SCENARIO_MODES
  const options = modes.map((mode) => ({
    id: mode,
    label: t(`claudeCode.modes.labels.${mode}`),
    description: t(`claudeCode.modes.hints.${mode}`),
    icon: MODE_ICONS[mode],
  }))

  return fallback ? [fallback, ...options] : options
}

/** Цвет подписи MODE - как под полем ввода: насколько свободно действует модель. */
export const modeTone = (value: string): ModeTone | undefined =>
  isMode(value) ? MODE_TONES[value] : undefined
