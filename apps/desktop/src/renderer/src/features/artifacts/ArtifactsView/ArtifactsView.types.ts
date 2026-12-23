import type { ArtifactCard, ArtifactWriting } from '@shared/artifacts'

import type { TileGrab, TilePress } from './ArtifactsView.hooks'

export type ShelfDay = { day: string; label: string; cards: ArtifactCard[] }

export type ShelfProps = {
  days: readonly ShelfDay[]
  writings: readonly ArtifactWriting[]
}

export type ShelfTileProps = { card: ArtifactCard; onPress: TilePress }

export type WritingTileProps = { writing: ArtifactWriting }

export type TileGhostProps = { grab: TileGrab }
