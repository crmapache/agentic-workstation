import type { InboxItem } from '@shared/inbox'
import type { ProviderId } from '@shared/providers'

import type { ChatTarget } from '../../../state/chat-targets.hooks'

export type NoticeMenuProps = { item: InboxItem }

/** Что умеет меню: чат у провайдера и ссылка в буфер. */
export type NoticeTools = {
  targets: readonly ChatTarget[]
  /** Чья панель открыта: чат идёт сразу к нему (ADR 0271); null - выбирают в меню сбоку. */
  opened: ProviderId | null
  /** Проект есть, чат есть где начать. */
  canStart: boolean
  startChat: (provider: ProviderId) => void
  copyLink: () => void
}

export type NoticeMenuItemsProps = NoticeTools & { onClose: () => void }
