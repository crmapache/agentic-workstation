import type { PanelTab } from '@shared/claude-panel-tabs'
import type { Project } from '@shared/workspace'

export type PanelTabBodyProps = {
  project: Project
  tab: PanelTab
}
