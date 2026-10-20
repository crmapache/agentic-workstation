import type { RunSummary } from '@shared/claude-scenario-runs'
import type { ScenariosView } from '@shared/claude-scenario-view'
import type { ScenarioCode } from '@shared/claude-scenarios'
import type { Project } from '@shared/workspace'

import type { ScenariosBand } from '../scenarios.types'

export type ScenariosHubProps = { project: Project }

export type HubHeaderProps = {
  project: Project
  /** Есть ли куда положить проектный сценарий: нет - новый ложится на личную полку. */
  canShare: boolean
}

export type BandBarProps = {
  project: Project
  band: ScenariosBand
  /** Хаб проекта; undefined - ещё не пришёл (счётчики стоят нулями). */
  view: ScenariosView | undefined
  live: readonly RunSummary[]
}

export type OutcomeStripProps = { project: Project; code: ScenarioCode | null }

export type AsksStripProps = { project: Project; live: readonly RunSummary[] }

export type HubBandProps = {
  project: Project
  band: ScenariosBand
  view: ScenariosView
  live: readonly RunSummary[]
}
