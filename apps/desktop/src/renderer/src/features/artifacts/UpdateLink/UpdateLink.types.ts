import type { ArtifactCard } from '@shared/artifacts'

export type UpdateLinkProps = { card: Pick<ArtifactCard, 'id' | 'behind'> }
