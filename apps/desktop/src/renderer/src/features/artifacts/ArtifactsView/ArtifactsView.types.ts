import type { ArtifactCard, ArtifactWriting } from '@shared/artifacts'

import type { TileGrab, TilePress } from './ArtifactsView.hooks'

export type ShelfDay = { day: string; label: string; cards: ArtifactCard[] }

/** false - поверх полки открыта страница: полка спрятана, но жива. */
export type ShelfPaneProps = { isShown: boolean }

export type ShelfProps = {
  days: readonly ShelfDay[]
  writings: readonly ArtifactWriting[]
}

export type TrashShelfProps = {
  /** Что нашлось поиском; trash - вся корзина проекта: «Empty trash» чистит её целиком. */
  cards: readonly ArtifactCard[]
  trash: readonly ArtifactCard[]
  now: number
}

export type TrashTileProps = { card: ArtifactCard; now: number; onErase: () => void }

export type ShelfTileProps = { card: ArtifactCard; onPress: TilePress }

export type WritingTileProps = { writing: ArtifactWriting }

export type TileGhostProps = { grab: TileGrab }
