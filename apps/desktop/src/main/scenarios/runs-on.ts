import type { Scenario, ScenarioCard } from '@shared/scenarios'

/**
 * На чём идут сессии прогона - правила движка: пустое у карточки - как у головы, пустое у головы -
 * как у новой вкладки провайдера. Чистые функции - держит тест.
 */

/** Модель и усилие сессии; пусто - решает сам CLI (его модель или усилие по умолчанию). */
export type RunsOn = { model: string; effort: string }

/** Модель и усилие новой вкладки провайдера - на них идут пустые поля сценария. */
export type RunDefaults = RunsOn

/** Голова прогона: своё или новой вкладки. */
export const headRunsOn = (scenario: Scenario, defaults: RunDefaults): RunsOn => ({
  model: scenario.head.model || defaults.model,
  effort: scenario.head.effort || defaults.effort,
})

/** Карточка: своё, иначе головы, иначе новой вкладки. */
export const cardRunsOn = (
  card: ScenarioCard,
  scenario: Scenario,
  defaults: RunDefaults,
): RunsOn => ({
  model: card.model || scenario.head.model || defaults.model,
  effort: card.effort || scenario.head.effort || defaults.effort,
})
