/** События хуков Codex в порядке жизни чата; незнакомое показывается своим именем, в конце. */
export const HOOK_EVENTS = [
  'sessionStart',
  'userPromptSubmit',
  'preModelRequest',
  'postModelRequest',
  'preToolUse',
  'permissionRequest',
  'postToolUse',
  'subagentStart',
  'subagentStop',
  'preCompact',
  'postCompact',
  'stop',
  'interrupt',
  'sessionEnd',
] as const

/** Ключ памяти раскрытой строки скрипта - рядом с уровнями и группами вида. */
export const HOOK_FOLD_PREFIX = 'codex-hook'
