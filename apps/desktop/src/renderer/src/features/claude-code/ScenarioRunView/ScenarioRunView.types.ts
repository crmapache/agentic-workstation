import type { RunLimit, RunQuestion, ScenarioRun } from '@shared/claude-scenario-runs'
import type { Project } from '@shared/workspace'

export type ScenarioRunViewProps = { project: Project; runId: string }

/**
 * Где открывается лента прогона: present - последняя строка, где что-то началось; top - наверху
 * то, что читать первым (вопрос, лимит, ошибка, итог законченного прогона).
 */
export type RunOpening = 'present' | 'top'

export type RunPageProps = { project: Project; run: ScenarioRun }

export type RunHeaderProps = { project: Project; run: ScenarioRun; mark: string }

export type RunBarProps = { run: ScenarioRun; now: number }

export type LimitStripProps = { limit: RunLimit }

export type EndBannerProps = { project: Project; run: ScenarioRun }

export type RunQuestionCardProps = { project: Project; runId: string; question: RunQuestion }

export type StopDialogProps = {
  /** Имя и метка прогона: два прогона одного сценария различаются только меткой. */
  subject: string
  onStop: () => void
  onClose: () => void
}
