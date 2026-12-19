import { OWN_TITLE_MAX } from '@shared/conversation'
import { hasMarkup } from '@shared/message-markup'

import { draftTitle } from '../../agents/conversation/conversation.utils'
import type { HistoryName } from '../../agents/panel/new-tab'
import type { StoredPanel } from '../../agents/panel/panel-state'

/**
 * Вкладки агента с `title`, которые раньше приняли его начало сообщения за имя от модели (Kimi
 * шлёт первые 200 знаков сообщения): такое длиннее любого имени - снова догадка, и следующее
 * сообщение назовёт разговор по-настоящему. Короткое начало от имени не отличить - остаётся.
 */
export const withoutPromptTitles = (stored: StoredPanel): StoredPanel => ({
  ...stored,
  conversations: stored.conversations.map((conversation) =>
    conversation.titleSource === 'llm' && conversation.title.length > OWN_TITLE_MAX
      ? { ...conversation, titleSource: 'heuristic' }
      : conversation,
  ),
})

/**
 * Имя прошлой сессии из списка агента. Kimi шлёт там начало первого сообщения, а не имя: с тегом
 * вложения это точно сообщение - словами человека и догадкой (ADR 0234), иначе - как назвал агент.
 */
export const listedName = (title: string): NonNullable<HistoryName> =>
  hasMarkup(title) ? { title: draftTitle(title), source: 'heuristic' } : { title, source: 'llm' }
