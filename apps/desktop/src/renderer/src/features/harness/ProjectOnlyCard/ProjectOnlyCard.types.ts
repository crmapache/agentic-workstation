import type { HarnessState } from '@shared/harness'
import type { HookScript, CodexHookView } from '@shared/project-harness'

import type { HOOK_EVENTS } from './ProjectOnlyCard.constants'

export type ProjectOnlyCardProps = { state: HarnessState }

export type HarnessFileRowProps = { onOpen: () => void }

export type HookEvent = (typeof HOOK_EVENTS)[number]

/** Строка списка: скрипт и всё, на что он срабатывает. */
export type HookRow = HookScript & { hooks: CodexHookView[] }

export type CodexHooksProps = {
  hooks: readonly CodexHookView[]
  scripts: readonly HookScript[]
}

export type HookScriptRowProps = { row: HookRow }

export type HookMomentsProps = { hooks: readonly CodexHookView[] }

export type HookConditionProps = { matcher: string }
