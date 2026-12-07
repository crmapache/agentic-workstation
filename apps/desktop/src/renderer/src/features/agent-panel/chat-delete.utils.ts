import type { Conversation } from '@shared/conversation'

import type { ChatDeletion } from './panel.types'

/**
 * Уйдёт ли с удалением последняя вкладка проекта: тогда панель покажет «Let's start», как после
 * закрытия последней, а не заведёт пустую сама. Прошлый разговор уносит вкладку, на которой он
 * открыт; закрытая вкладка открытые не трогает.
 */
export const leavesProjectEmpty = (
  conversations: readonly Pick<Conversation, 'id' | 'projectPath' | 'sessionId'>[],
  projectPath: string,
  target: ChatDeletion,
): boolean => {
  const ofProject = conversations.filter((one) => one.projectPath === projectPath)
  const left = ofProject.filter((one) => {
    if (target.kind === 'tab') return one.id !== target.conversationId
    if (target.kind === 'history') return one.sessionId !== target.sessionId

    return true
  })

  return ofProject.length > 0 && left.length === 0
}
