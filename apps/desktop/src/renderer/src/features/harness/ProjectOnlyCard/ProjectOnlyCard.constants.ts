import type { CodexHookView, HarnessDiffRow, HarnessFileStatus } from '@shared/project-harness'

import type { BadgeTone } from '@agentic-workstation/ui/Badge.types'

export const FILE_TONES: Record<HarnessFileStatus, BadgeTone> = {
  missing: 'neutral',
  new: 'accent',
  approved: 'success',
  changed: 'warning',
}

export const HOOK_TONES: Record<CodexHookView['state'], BadgeTone> = {
  approved: 'success',
  new: 'accent',
  changed: 'warning',
}

/** Знак строки разницы; пропуск неизменного - многоточием. */
export const ROW_SIGNS: Record<HarnessDiffRow['kind'], string> = {
  add: '+',
  del: '−',
  same: '',
  gap: '…',
}
