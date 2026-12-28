import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

import type { CheckedFileStatus } from './CheckedFileCard.types'

export const STATUS_TONES: Record<CheckedFileStatus, BadgeTone> = {
  ready: 'success',
  allowed: 'success',
  refused: 'danger',
  unchecked: 'warning',
}

export const STATUS_KEYS = {
  ready: 'agentPanel.checkedFile.ready',
  allowed: 'agentPanel.checkedFile.allowed',
  refused: 'agentPanel.checkedFile.refused',
  unchecked: 'agentPanel.checkedFile.unchecked',
} as const satisfies Record<CheckedFileStatus, string>
