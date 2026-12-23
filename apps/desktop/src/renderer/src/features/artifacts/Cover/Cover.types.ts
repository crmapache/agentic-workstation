import type { ArtifactCard } from '@shared/artifacts'

export type CoverProps = { card: Pick<ArtifactCard, 'cover' | 'palette' | 'project' | 'changedAt'> }
