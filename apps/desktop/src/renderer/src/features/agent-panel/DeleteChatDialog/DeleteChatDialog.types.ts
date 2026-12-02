import type { Project } from '@shared/workspace'

import type { ChatDeletion } from '../panel.types'

export type DeleteChatDialogProps = {
  project: Project
  /** Что просят удалить; null - вопроса нет. */
  target: ChatDeletion | null
}
