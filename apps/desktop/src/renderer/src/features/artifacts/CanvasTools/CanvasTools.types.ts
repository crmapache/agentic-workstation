import type { ArtifactCard } from '@shared/artifacts'

import type { CanvasWidth } from '../../../state/artifacts.store'

export type CanvasToolsProps = {
  card: ArtifactCard
  width: CanvasWidth
  onWidth: (width: CanvasWidth) => void
}
