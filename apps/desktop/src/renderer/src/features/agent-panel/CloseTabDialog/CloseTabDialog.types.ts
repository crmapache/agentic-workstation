import type { Conversation } from '@shared/conversation'

export type CloseTabDialogProps = {
  /** Вкладки проекта: вкладку, о которой спрашивают, закрыли в другом месте - вопроса нет. */
  conversations: readonly Conversation[]
}
