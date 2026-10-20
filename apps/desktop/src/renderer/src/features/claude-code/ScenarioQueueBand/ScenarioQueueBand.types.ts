import type { RunSummary } from '@shared/claude-scenario-runs'
import type { ScenariosView } from '@shared/claude-scenario-view'
import type { ScenarioQueued } from '@shared/claude-scenarios'
import type { Project } from '@shared/workspace'

import type { QueueStanding } from '../scenarios-queue.utils'

export type ScenarioQueueBandProps = {
  project: Project
  view: ScenariosView
  /** Идущие прогоны проекта (useScenarioLive). */
  live: readonly RunSummary[]
}

export type QueueHeldProps = {
  standing: Extract<QueueStanding, { kind: 'held' }>
  /** Есть что запускать дальше - иначе «продолжить» нечего предлагать. */
  canGoOn: boolean
  onOpenRun: (runId: string) => void
  onGoOn: () => void
  onClear: () => void
}

export type QueueGoingProps = {
  standing: Extract<QueueStanding, { kind: 'going' }>
  onOpenRun: (runId: string) => void
}

export type QueueEntryRowProps = {
  entry: ScenarioQueued
  /** Место в очереди с единицы. */
  place: number
  /** Метка из ответа - когда этот сценарий стоит в очереди не один. */
  mark: string
  isFirst: boolean
  isLast: boolean
  onMode: (entry: ScenarioQueued) => void
  onMove: (entry: ScenarioQueued, by: number) => void
  onRemove: (entry: ScenarioQueued) => void
}
