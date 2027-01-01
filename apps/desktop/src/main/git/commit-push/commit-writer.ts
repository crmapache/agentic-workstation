import { join } from 'node:path'

import type { AiChoice } from '@shared/ide-prefs'
import type { ProviderId } from '@shared/providers'
import { MINUTE_MS } from '@shared/time-units'

import { askChain } from '../../providers/ask-chain'
import type { AskProvider } from '../../providers/ask-provider'
import type { CommitDiff } from './commit-diff'
import { commitPrompt, commitMessageOf, COMMIT_MESSAGE_SCHEMA } from './commit-prompt'

/** Один провайдер пишет сообщение не дольше двух минут: дальше - следующий в цепочке. */
const ASK_MS = 2 * MINUTE_MS

/**
 * Модель по умолчанию у работы: Claude Code пишет сообщение коммита на Haiku - быстро и
 * дёшево, а большего тема коммита не требует. У прочих - модель провайдера по умолчанию.
 */
const modelOf = (choice: AiChoice): string =>
  choice.model || (choice.provider === 'claude' ? 'haiku' : '')

export type CommitMessage = { message: string; by: ProviderId } | { refusals: string[] }

/**
 * Сообщение коммита по цепочке из Settings → Git: не ответил провайдер - спрашивается следующий
 * (askChain).
 */
export const writeCommitMessage = async (
  ask: AskProvider,
  chain: readonly AiChoice[],
  diff: CommitDiff,
  place: { dataDir: string; projectPath: string },
): Promise<CommitMessage> => {
  const answer = await askChain(ask, chain, {
    prompt: commitPrompt(diff),
    schema: COMMIT_MESSAGE_SCHEMA,
    cwd: join(place.dataDir, 'commit-message'),
    projectPath: place.projectPath,
    timeoutMs: ASK_MS,
    modelOf,
    read: commitMessageOf,
    empty: 'the answer has no commit message.',
  })

  return 'value' in answer ? { message: answer.value, by: answer.by } : answer
}
