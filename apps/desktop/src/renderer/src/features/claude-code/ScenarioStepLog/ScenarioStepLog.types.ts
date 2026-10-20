import type { ConversationFeed } from '@shared/claude-feed'
import type { ScenarioRun } from '@shared/claude-scenario-runs'
import type { Project } from '@shared/workspace'

import type { RunPage } from '../scenarios.types'

/** Страница лога шага: какой шаг и чей у него разговор. */
export type LogPage = Extract<RunPage, { kind: 'log' }>

export type ScenarioStepLogProps = { project: Project; run: ScenarioRun; page: LogPage }

export type StepLogFeedProps = {
  project: Project
  runId: string
  page: LogPage
  feed: ConversationFeed
}
