import type { ImageAttachment } from '@shared/claude'
import type { EditorRef, DraftQuote, DraftToken, MessageDraft } from '@shared/claude-draft'

/** Черновик поля ввода: текст с вложениями вперемешку и цитаты над полем. */
export type ComposerDraft = { tokens: DraftToken[]; quotes: DraftQuote[] }

/**
 * Откуда правка поля. hand - человек ушёл от написанного (цепочка улучшения кончается);
 * history - шаг собственной истории отмен (те же слова, что были); renumber - сменились
 * только номера картинок или чип узнал свой путь на диске; improve - в поле встал
 * вариант кнопки «улучшить промпт».
 */
export type DraftEdit = 'hand' | 'history' | 'renumber' | 'improve'

/** Сообщение к отправке: текст для CLI, картинки, куски для ленты и очереди, открытый файл. */
export type OutgoingMessage = {
  text: string
  images: ImageAttachment[]
  draft: MessageDraft
  editor: EditorRef | null
}
