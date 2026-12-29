import type { ConversationOps } from '../agents/panel/panel-actions'
import { acpOf } from './conversation/acp-conversation'
import { rewindAcp, previewAcpRewind } from './conversation/acp-rewind'

/** Действия над разговором ACP: чего агент не умеет, окно не показывает. */
export const ACP_OPS: ConversationOps = {
  stopped: () => undefined,
  answerReopened: () => false,
  options: (_runtime, options) => options,
  sessionInfo: (runtime) => {
    const { feed } = acpOf(runtime)

    feed.builder.addNotice('session', runtime.meta.sessionId)
    feed.flush()
  },
  revertChanges: () => Promise.reject(new Error('ACP: отката хода нет')),
  stopTask: () => undefined,
  getImage: (runtime, messageId, index) =>
    Promise.resolve(acpOf(runtime).feed.images.get(messageId)?.[index] ?? null),
  // Откат - только кода, обратными правками по диффам ленты (acp-rewind.ts).
  previewRewind: (runtime, messageId) => previewAcpRewind(runtime, messageId),
  rewind: (runtime, messageId, scope) => rewindAcp(runtime, messageId, scope),
}
