import type { Conversation } from '@shared/conversation'

/**
 * Какие запасные вкладки убрать: в проекте рядом уже есть разговор, о котором просили (открыл
 * человек, агент, телефон, вернулся из истории), а в запасную человек ничего не писал. Писал -
 * вкладка уже его, даже если поле снова пустое: Send очищает поле раньше, чем сообщение доходит
 * до главного процесса, и пустое поле в этот миг - не повод её убирать.
 */
export const sparesToDrop = (
  conversations: readonly Conversation[],
  isWritten: (conversationId: string) => boolean,
): string[] => {
  const busyProjects = new Set(
    conversations.filter((one) => one.spare !== true).map((one) => one.projectPath),
  )

  return conversations
    .filter((one) => one.spare === true && busyProjects.has(one.projectPath) && !isWritten(one.id))
    .map((one) => one.id)
}
