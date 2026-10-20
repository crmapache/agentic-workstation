import type { RunLimit, RunSummary } from '@shared/claude-scenario-runs'
import type { ScenariosView, ScenarioRunControl } from '@shared/claude-scenario-view'
import type { Project } from '@shared/workspace'

export type ScenarioRunsProps = {
  project: Project
  view: ScenariosView
  /** Идущие прогоны проекта - единственная правда о том, что идёт. */
  live: readonly RunSummary[]
}

export type RunsHeadingProps = { label: string; note: string }

export type LiveRunCardProps = {
  run: RunSummary
  /** Какой это прогон сценария; пусто - он у сценария один. */
  mark: string
  now: number
  onOpen: (runId: string) => void
  onControl: (runId: string, action: ScenarioRunControl) => void
  onStop: (run: RunSummary) => void
}

export type RunReadingsProps = { run: RunSummary; now: number }

export type RunLimitLineProps = { limit: RunLimit }

export type PastRunsTableProps = {
  runs: readonly RunSummary[]
  /** Сколько строк раскрыто. */
  shown: number
  now: number
  onOpen: (runId: string) => void
  onStar: (run: RunSummary) => void
  onDelete: (run: RunSummary) => void
  onMore: () => void
  onFewer: () => void
}

export type PastRunRowProps = {
  run: RunSummary
  now: number
  onOpen: (runId: string) => void
  onStar: (run: RunSummary) => void
  onDelete: (run: RunSummary) => void
}
