import { lazy } from 'react'

import type { ArtifactCardSlot } from '../../state/artifact-card.context'

/** Карточка страницы для ленты чата: с ней едет кит обложек, поэтому грузится, когда понадобилась. */
export const ARTIFACT_CARD: ArtifactCardSlot = {
  Card: lazy(() =>
    import('../../features/artifacts/ArtifactCard/ArtifactCard').then((module) => ({
      default: module.ArtifactCard,
    })),
  ),
}
