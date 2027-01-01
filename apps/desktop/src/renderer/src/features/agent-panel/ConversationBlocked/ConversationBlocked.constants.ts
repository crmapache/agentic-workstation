import type { ParseKeys } from 'i18next'
import { Lock, FolderX, CircleAlert, SquareTerminal } from 'lucide-react'

import type { ConversationError } from '@shared/conversation'
import type { HarnessRefusalCode } from '@shared/project-harness'

import type { BlockedView } from './ConversationBlocked.types'

/**
 * Пропавшая папка, CLI и сбой подготовки исправляются вне панели - карточка спокойная, без
 * акцента вопроса.
 */
export const BLOCKED_VIEWS: Record<ConversationError, BlockedView> = {
  'project-missing': {
    icon: FolderX,
    titleKey: 'agentPanel.blocked.missingTitle',
    textKey: 'agentPanel.blocked.missingText',
  },
  'cli-not-found': {
    icon: SquareTerminal,
    titleKey: 'agentPanel.blocked.cliTitle',
    textKey: 'agentPanel.blocked.cliText',
  },
  'start-failed': {
    icon: CircleAlert,
    titleKey: 'agentPanel.blocked.startTitle',
    textKey: 'agentPanel.blocked.startText',
  },
  // Слова причины - по её коду (REFUSAL_KEYS), эти - если кода нет.
  'harness-refused': {
    icon: Lock,
    titleKey: 'agentPanel.blocked.harnessTitle',
    textKey: 'agentPanel.blocked.harness.leak',
  },
}

/** Почему запуск в проекте «только проектный харнес» не состоялся (ADR 0319). */
export const REFUSAL_KEYS: Record<HarnessRefusalCode, ParseKeys> = {
  store: 'agentPanel.blocked.harness.store',
  settings: 'agentPanel.blocked.harness.settings',
  journal: 'agentPanel.blocked.harness.journal',
  mcp: 'agentPanel.blocked.harness.mcp',
  leak: 'agentPanel.blocked.harness.leak',
  'codex-sign-in': 'agentPanel.blocked.harness.codexSignIn',
  'shared-account': 'agentPanel.blocked.harness.sharedAccount',
  provider: 'agentPanel.blocked.harness.provider',
}
