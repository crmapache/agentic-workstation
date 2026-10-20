import type { FeedbackPickNote, FeedbackAttachment } from '@shared/claude-feedback'

export type FeedbackFilesProps = {
  attachments: readonly FeedbackAttachment[]
  /** Что из последнего выбора не встало в список; null - сказать нечего. */
  note: FeedbackPickNote | null
}
