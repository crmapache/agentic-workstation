import type { ArtifactCard } from '@shared/artifacts'

import type { IconButtonProps } from '@agentic-workstation/ui/IconButton.types'

export type ArtifactMenuProps = { card: ArtifactCard; size?: IconButtonProps['size'] }

/** Окно, которое открывает пункт меню. */
export type ArtifactDialog = 'versions' | 'delete'
