import type { NoticeCode, NoticeFeedItem } from '@shared/conversation-feed'

/** Отметки судьбы выбора модели. */
export type ModelNoteCode = Extract<NoticeCode, 'model-stuck' | 'model-swap'>

export type ModelNoteRowProps = {
  /** Отметка model-stuck или model-swap: detail - первая модель, subject - вторая. */
  item: NoticeFeedItem & { code: ModelNoteCode }
}
