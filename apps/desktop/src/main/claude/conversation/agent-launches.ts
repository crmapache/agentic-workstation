import { readAgentLaunch } from '../feed/agent-launch'
import type { ConversationRuntime } from '../../agents/conversation/conversation-runtime'
import { claudeOf } from './claude-conversation'

/**
 * Продолженные агенты, которые встали своей карточкой (`AgentLines`): их первый запуск знает
 * только диск. Разговор читает его и связывает строки агента с карточкой - лента пересаживает
 * уже пришедшие и ведёт туда будущие. Сведений нет - карточка остаётся с шагами из task_progress.
 */
export const linkResumedAgents = (runtime: ConversationRuntime): void => {
  const { feed } = claudeOf(runtime)
  const unlinked = feed.builder.agents.takeUnlinked()

  if (unlinked.length === 0) return

  const { projectPath, sessionId, fork } = runtime.meta
  const sessions = fork ? [sessionId, fork.sourceSessionId] : [sessionId]

  for (const taskId of unlinked) {
    void readAgentLaunch(projectPath, sessions, taskId).then((launchId) => {
      if (!launchId) return

      feed.builder.agents.linkLaunch(taskId, launchId)
      feed.schedule()
    })
  }
}
