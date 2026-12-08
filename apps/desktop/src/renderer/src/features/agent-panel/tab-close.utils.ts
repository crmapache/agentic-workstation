import type { Conversation } from '@shared/conversation'
import { isWorking, isBlankChat } from '@shared/conversation'

import type { ComposerDraft } from './draft.types'
import { hasContent } from './draft.utils'
import type { CloseQuestion } from './panel.types'

/**
 * Можно ли закрыть вкладку - крестиком, средней кнопкой и ⌘W. Закреплённую - нет, пока её не
 * открепят. Последнюю пустую - нет: на её месте встал бы экран «Let's start», где та же кнопка
 * нового разговора.
 */
export const isClosableTab = (conversation: Conversation, tabCount: number): boolean =>
  conversation.pinned !== true && (tabCount > 1 || !isBlankChat(conversation))

/**
 * О чём спросить перед закрытием вкладки; null - закрыть сразу. Набранное в поле спрашивает
 * при любом закрытии: крестик легко задеть, а текст пишут долго. Работающий агент сам по себе
 * спрашивает только у ⌘W (byKey): клавишу жмут, думая, что фокус в редакторе, а крестик
 * целится в конкретную вкладку. Пробелы - не текст.
 */
export const closeQuestion = (
  conversation: Conversation,
  draft: ComposerDraft | undefined,
  byKey: boolean,
): CloseQuestion | null => {
  const working = isWorking(conversation)

  if (draft && hasContent(draft)) return working ? 'unsentWorking' : 'unsent'

  return byKey && working ? 'working' : null
}
