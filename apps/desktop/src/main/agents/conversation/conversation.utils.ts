import { spokenText } from '@shared/message-markup'

import { DRAFT_TITLE_CHARS } from './conversation.constants'

/**
 * Временный заголовок вкладки из первого сообщения: одна строка, обрезана по слову. Слова -
 * как человек видел сообщение в поле (spokenText): карточка трекера - своим номером и
 * заголовком, а не тегом со ссылкой. Codex своего имени разговору не даёт, и тег оставался на
 * вкладке навсегда.
 */
export const draftTitle = (text: string): string => {
  const flat = spokenText(text).replace(/\s+/g, ' ').trim()

  if (flat.length <= DRAFT_TITLE_CHARS) return flat

  const cut = flat.slice(0, DRAFT_TITLE_CHARS)
  const space = cut.lastIndexOf(' ')

  return `${space > DRAFT_TITLE_CHARS / 2 ? cut.slice(0, space) : cut}…`
}
