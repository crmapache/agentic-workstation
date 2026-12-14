import type { ImageAttachment } from '@shared/conversation'
import type { UserFeedItem } from '@shared/conversation-feed'
import type { EditorRef } from '@shared/message-draft'
import { isSlashCommand } from '@shared/slash-catalog'
import type { VoiceOutgoing } from '@shared/voice'

import { rankOf } from '../tabs/tab-names'
import type { ConversationRuntime } from './conversation-runtime'
import { draftTitle } from './conversation.utils'
import type { Outgoing } from './outbox'

/**
 * Лента драйвера, куда встаёт сообщение человека. images - картинки ленты по id сообщения
 * адресами data:, у тех, кто держит их сам (Claude берёт их из транскрипта).
 */
export type PersonFeed = {
  builder: {
    addUserMessage: (
      id: string,
      text: string,
      images: ImageAttachment[],
      steering: boolean,
      extra?: Pick<UserFeedItem, 'draft' | 'editor' | 'auto' | 'voice'>,
    ) => void
  }
  images?: Map<string, readonly string[]>
  schedule: () => void
}

/** Сообщение в ленте: имя строки, текст для ленты и написала ли его панель сама. */
export type PersonLine = { id: string; shown: string; auto: Outgoing['auto'] }

/** Заметки, которые сообщение несёт рядом с текстом; у команды «/» их нет. */
export type PersonNotes = { editor: EditorRef | null; voice: VoiceOutgoing | null }

/**
 * Сообщение человека - во вкладку и ленту одним правилом у всех провайдеров (ADR 0083). Имя
 * вкладки по первому сообщению - только поверх заглушки: имя от модели и человека оно не
 * перебивает (tabs/tab-names.ts), а по словам панели вкладку не называют. Команда «/» - приказ
 * разговору, а не вопрос про код: заметки о редакторе и голоса она не несёт. Заметки уходят
 * драйверу: в свой протокол он ставит их сам (voice.md).
 */
export const addPersonMessage = (
  runtime: ConversationRuntime,
  feed: PersonFeed,
  message: Outgoing,
  steering: boolean,
  line: PersonLine,
): PersonNotes => {
  const { text, images } = message
  const command = isSlashCommand(text)
  const editor = command ? null : (message.editor ?? null)
  const voice = command ? null : (message.voice ?? null)

  if (rankOf(runtime.meta.titleSource) < rankOf('heuristic') && text && !line.auto) {
    runtime.update({ title: draftTitle(text), titleSource: 'heuristic' })
  }

  if (feed.images && images.length > 0) {
    feed.images.set(
      line.id,
      images.map((image) => `data:${image.mediaType};base64,${image.data}`),
    )
  }

  feed.builder.addUserMessage(line.id, line.shown, images, steering, {
    draft: message.draft ?? undefined,
    editor: editor ?? undefined,
    auto: line.auto,
    voice: voice ? { lang: voice.lang } : undefined,
  })
  feed.schedule()

  return { editor, voice }
}
