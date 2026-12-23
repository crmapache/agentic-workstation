import type { ArtifactCard } from '@shared/artifacts'

import type { ButtonProps } from '@agentic-workstation/ui/Button.types'

export type ShareButtonProps = {
  card: ArtifactCard
  /** Только значок: на плитке полки, где под кнопку со словом места нет. */
  isCompact?: boolean | undefined
  size?: ButtonProps['size']
  variant?: ButtonProps['variant']
}

export type SharePanelProps = { card: ArtifactCard }
