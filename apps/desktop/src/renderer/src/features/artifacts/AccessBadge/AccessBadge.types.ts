import type { ArtifactCard } from '@shared/artifacts'

export type AccessBadgeProps = { card: Pick<ArtifactCard, 'access' | 'waiting' | 'behind'> }
