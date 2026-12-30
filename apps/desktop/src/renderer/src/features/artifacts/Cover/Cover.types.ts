import type { ArtifactCard } from '@shared/artifacts'

export type CoverProps = {
  card: Pick<
    ArtifactCard,
    'id' | 'kind' | 'version' | 'cover' | 'palette' | 'project' | 'changedAt'
  >
}
