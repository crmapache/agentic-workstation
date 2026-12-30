import type { ArtifactCard } from '@shared/artifacts'

export type VersionMenuProps = {
  card: ArtifactCard
  /** Какую версию смотрят сейчас. */
  version: string
  /** Показать эту; null - показанную, и дальше за ней следить. */
  onPick: (version: string | null) => void
}
