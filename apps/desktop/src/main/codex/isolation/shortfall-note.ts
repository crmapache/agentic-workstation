import type { AppServerProcess } from '../app-server/app-server-process'
import { codexOf } from '../conversation/codex-conversation'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'

/**
 * Строки ленты о проектном, которого Codex не взял (ADR 0319): инструкции длиннее предела он режет
 * молча, неодобренные хуки молча не запускает. Одно и то же в разговоре не повторяется.
 */
export const noteShortfall = async (
  runtime: ConversationRuntime,
  server: AppServerProcess,
  opened: unknown,
): Promise<void> => {
  const codex = codexOf(runtime)
  const { instructions, waitingHooks } = await codex.host
    .isolation()
    .shortfall(server, runtime.meta.projectPath, opened)
  const said = JSON.stringify([instructions, waitingHooks])

  if (said === codex.shortfallNoted) return

  codex.shortfallNoted = said

  const { builder } = codex.feed

  if (instructions) {
    builder.addNotice('instructions-cut', `${instructions.bytes}/${instructions.limit}`)
  }
  if (waitingHooks > 0) builder.addNotice('hooks-waiting', String(waitingHooks))
  if (instructions || waitingHooks > 0) codex.feed.flush()
}
