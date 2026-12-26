import type { TrackerTemplate } from '@shared/tracker'

export type NewListProps = { onPick: (template: TrackerTemplate) => void }

export type TemplateTileProps = { template: TrackerTemplate; onPick: () => void }

export type TemplatePreviewProps = { template: TrackerTemplate }
