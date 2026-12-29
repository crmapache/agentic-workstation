import type { ConversationOps } from '../agents/panel/panel-actions'
import { openCodeOf } from './conversation/opencode-conversation'
import { rewindOpenCode, previewOpenCodeRewind } from './conversation/opencode-rewind'

/** Действия над разговором OpenCode: чего OpenCode не умеет, окно не показывает. */
export const OPENCODE_OPS: ConversationOps = {
  stopped: () => undefined,
  answerReopened: () => false,
  options: (_runtime, options) => options,
  sessionInfo: (runtime) => {
    const { feed } = openCodeOf(runtime)

    feed.builder.addNotice('session', runtime.meta.sessionId)
    feed.flush()
  },
  revertChanges: () => Promise.reject(new Error('Откат хода у OpenCode - откатом к сообщению')),
  stopTask: () => undefined,
  getImage: (runtime, messageId, index) =>
    Promise.resolve(openCodeOf(runtime).feed.images.get(messageId)?.[index] ?? null),
  previewRewind: (runtime, messageId) => previewOpenCodeRewind(runtime, messageId),
  rewind: (runtime, messageId, scope) => rewindOpenCode(runtime, messageId, scope),
}
