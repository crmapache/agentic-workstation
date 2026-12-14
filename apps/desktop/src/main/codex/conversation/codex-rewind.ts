import type { RewindScope, RewindOutcome, RewindPreview } from '@shared/rewind'

import { previewOf, planCodeRevert, writeCodeRevert } from '../../agents/changes/code-revert'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { REWIND_STOP_WAIT_MS } from '../../agents/conversation/conversation.constants'
import { changesFrom } from './codex-code-rewind'
import { codexOf } from './codex-conversation'

/** Текст сообщения, к которому откатились, - обратно в поле. */
const ownText = (runtime: ConversationRuntime, messageId: string): string => {
  const item = codexOf(runtime).feed.builder.items.find((entry) => entry.id === messageId)

  return item?.kind === 'user' ? item.text : ''
}

/** Откат кода к сообщению - сухим прогоном обратных правок: для диалога до нажатия. */
export const previewCodexRewind = async (
  runtime: ConversationRuntime,
  messageId: string,
): Promise<RewindPreview> => {
  const { projectPath } = runtime.meta
  const items = codexOf(runtime).feed.builder.items

  return previewOf(await planCodeRevert(changesFrom(items, messageId), projectPath), projectPath)
}

/** Разговор - к сообщению: ход, который оно начало, и всё после него уходят. */
const cutConversation = async (
  runtime: ConversationRuntime,
  messageId: string,
  turnId: string,
  revert: (threadId: string, beforeTurnId: string) => Promise<boolean>,
): Promise<boolean> => {
  const { feed } = codexOf(runtime)
  const queuedAtPress = runtime.meta.queue.map((item) => item.id)

  if (!(await revert(runtime.meta.sessionId, turnId))) return false

  for (const held of runtime.held) runtime.session?.dismiss(held)

  feed.builder.truncateFrom(messageId)
  feed.turns.truncateFrom(messageId)
  runtime.closeRewound(queuedAtPress)

  return true
}

/**
 * Откат Codex к сообщению. Разговор - `thread/revert` с ходом, который оно начало: ход и всё
 * после него уходят из журнала потока и из ленты, вопросы снимаются, очередь, нажатая до
 * отката, не уходит. Код - обратными правками (копий файлов у Codex нет): сначала сухой
 * прогон, и если хоть один файл после правок меняли, не трогается ничего. Идущий ход сначала
 * останавливается. revert - сессией разговора (у потока один писатель).
 */
export const rewindCodex = async (
  runtime: ConversationRuntime,
  messageId: string,
  scope: RewindScope,
  revert: (threadId: string, beforeTurnId: string) => Promise<boolean>,
): Promise<RewindOutcome> => {
  const { feed } = codexOf(runtime)
  const turnId = feed.turns.turnOf(messageId)
  const withCode = scope !== 'conversation'
  const withConversation = scope !== 'code'

  if (withConversation && !turnId) return { rewound: false, reason: 'gone', detail: '' }

  const prefill = ownText(runtime, messageId)

  if (runtime.turnActive) {
    runtime.interrupt()

    if (!(await runtime.waitTurnEnd(REWIND_STOP_WAIT_MS)))
      return { rewound: false, reason: 'busy', detail: '' }
  }

  const plan = withCode
    ? await planCodeRevert(changesFrom(feed.builder.items, messageId), runtime.meta.projectPath)
    : null

  if (plan && !plan.ok) return { rewound: false, reason: 'code', detail: plan.reason }
  if (withConversation && turnId && !(await cutConversation(runtime, messageId, turnId, revert))) {
    return { rewound: false, reason: 'notSaved', detail: '' }
  }

  const filesFailed = plan?.ok ? await writeCodeRevert(plan.files) : null

  return { rewound: true, prefill: withConversation ? prefill : '', filesFailed }
}
