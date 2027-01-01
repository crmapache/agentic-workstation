import type { ReactNode } from 'react'

import type {
  NoticeCode,
  LimitFeedItem,
  RetryFeedItem,
  NoticeFeedItem,
  CompactFeedItem,
  ModelSwitchFeedItem,
} from '@shared/conversation-feed'

/** Служебная строка ленты: отметка, компакт, повтор, смена модели, лимит. */
export type ServiceItem =
  NoticeFeedItem | CompactFeedItem | RetryFeedItem | ModelSwitchFeedItem | LimitFeedItem

export type NoticeRowProps = {
  item: ServiceItem
}

export type CheckpointRowProps = {
  /** Короткий чип отметки: CLEAR, REWIND, FORK, EARLIER. */
  chip: string
  children: ReactNode
  /** Отметка - кнопка («load earlier messages»). */
  onClick?: (() => void) | undefined
}

export type NoticeItemProps = { item: NoticeFeedItem }

/**
 * Отметка, суженная до кодов своей строки: NoticeRow отдаёт строке только её коды, а строка
 * разбирает их все - новый код без ветки не соберётся ни там, ни здесь.
 */
export type NoticeOf<C extends NoticeCode> = NoticeFeedItem & { code: C }

/** Отметки с подписью (NoticeLabelRow). */
export type LabelNoticeCode = Extract<
  NoticeCode,
  | 'process-exited'
  | 'fast'
  | 'outranked'
  | 'connectors-missing'
  | 'harness-changed'
  | 'instructions-cut'
  | 'hooks-waiting'
  | 'command-lost'
  | 'monitor-lost'
  | 'wakeup-lost'
  | 'background-report'
>

export type CompactRowProps = { item: CompactFeedItem }

export type RetryRowProps = { item: RetryFeedItem }

export type LimitRowProps = { item: LimitFeedItem }

export type SessionFieldProps = {
  name: string
  note?: string | undefined
  value: string
}
