import type { ChipThread } from '@shared/artifact-link'

import type { Thread } from '@agentic-workstation/artifact-kit/comments/thread'
import { sideOf, spotName } from '@agentic-workstation/artifact-kit/comments/thread'

/** Ветки, выбранные на странице, - словами для чата: удалённые сообщения не едут. */
export const chipThreadsOf = (threads: readonly Thread[], ids: readonly string[]): ChipThread[] =>
  threads
    .filter((thread) => ids.includes(thread.id))
    .map((thread) => ({
      id: thread.id,
      about: spotName(thread.at),
      messages: thread.messages
        .filter((message) => !message.gone)
        .map((message) => ({ by: message.by, side: sideOf(message), text: message.text })),
    }))
