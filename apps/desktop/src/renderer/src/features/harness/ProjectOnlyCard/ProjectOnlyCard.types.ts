import type { HarnessState } from '@shared/harness'
import type { CodexHookView, HarnessDiffRow, HarnessFileView } from '@shared/project-harness'

export type ProjectOnlyCardProps = { state: HarnessState }

export type HarnessFileRowProps = {
  file: HarnessFileView
  isBusy: boolean
  onOpen: (() => void) | null
  onApprove: (hash: string) => void
}

export type FileDiffProps = { rows: readonly HarnessDiffRow[] }

export type CodexHooksProps = {
  hooks: readonly CodexHookView[]
  isBusy: boolean
  onApprove: (hashes: string[]) => void
}
