import type { FeedItem } from '@shared/conversation-feed'
import { readLanguage } from '@shared/text-language'
import type { VoiceLanguage } from '@shared/voice'

import {
  CONTINUE_WORDS,
  CONTINUE_FALLBACK,
  CONTINUE_LANGUAGE_MESSAGES,
} from './continue-chip.constants'
import { plainText } from './draft.utils'
import { messageDraft } from './message.utils'

/**
 * На каком языке человек пишет в этом разговоре (ADR 0165): по его последним сообщениям, с
 * конца, пока язык не станет ясен. Считаются только набранные слова - пути, карточки и цитаты
 * из чипов язык не меняют; сообщения панели (PANEL, они английские) не в счёт; сказанное
 * голосом несёт язык сразу. null - не узнался.
 */
export const speakerLanguage = (items: readonly FeedItem[]): VoiceLanguage | null => {
  let text = ''
  let read = 0

  for (let index = items.length - 1; index >= 0 && read < CONTINUE_LANGUAGE_MESSAGES; index -= 1) {
    const item = items[index]

    if (item?.kind !== 'user' || item.auto) continue
    if (item.voice) return item.voice.lang

    text = `${plainText(messageDraft(item).tokens)}\n${text}`
    read += 1

    const { language, sure } = readLanguage(text)

    if (language && sure) return language
  }

  return readLanguage(text).language
}

/** Слово чипа «продолжить» на языке человека; не узнался - по-английски. */
export const continueWord = (items: readonly FeedItem[]): string =>
  CONTINUE_WORDS[speakerLanguage(items) ?? CONTINUE_FALLBACK]
