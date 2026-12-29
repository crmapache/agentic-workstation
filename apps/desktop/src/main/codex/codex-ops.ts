import type { ConversationOps } from '../agents/panel/panel-actions'
import { codexOf } from './conversation/codex-conversation'
import { rewindCodex, previewCodexRewind } from './conversation/codex-rewind'

/** Действия над разговором Codex: чего Codex не умеет, окно не показывает. */
export const CODEX_OPS: ConversationOps = {
  stopped: () => undefined,
  answerReopened: () => false,
  options: (_runtime, options) => options,
  sessionInfo: (runtime) => {
    const { feed } = codexOf(runtime)

    feed.builder.addNotice('session', runtime.meta.sessionId)
    feed.flush()
  },
  revertChanges: () => Promise.reject(new Error('Откат файлов Codex - шаг 3.6')),
  stopTask: () => undefined,
  getImage: (runtime, messageId, index) =>
    Promise.resolve(codexOf(runtime).feed.images.get(messageId)?.[index] ?? null),
  previewRewind: (runtime, messageId) => previewCodexRewind(runtime, messageId),
  // Откат - сессией самого разговора (поднимется, если её нет): у потока один писатель.
  rewind: (runtime, messageId, scope) =>
    rewindCodex(runtime, messageId, scope, async (threadId, beforeTurnId) => {
      await runtime.prepareSession()

      const live = codexOf(runtime).live

      return live
        ? live.server.request('thread/revert', { threadId, beforeTurnId }).then(
            () => true,
            () => false,
          )
        : false
    }),
}
