import type { DraftToken } from '@shared/message-draft'
import type { ProviderId } from '@shared/providers'

/**
 * Куски поля ввода чата в буфере обмена: рядом с текстом в text/html едет полное описание кусков,
 * и вставка в поле чата IDE возвращает чипы живыми. Кладут их и само поле (копия набранного), и
 * другие части окна (отправленное сообщение ленты, ссылка на карточку трекера, ADR 0113).
 */

/** Метка своего содержимого в text/html буфера. */
export const CLIPBOARD_ATTRIBUTE = 'data-agentic-workstation-tokens'

/** Метка мест картинок рядом с кусками: байтов у них в окне нет, их достанет вставка. */
export const PICTURES_ATTRIBUTE = 'data-agentic-workstation-pictures'

/**
 * Картинка отправленного сообщения в буфере: куска at (номер в кусках буфера) и её место в
 * журнале провайдера - image-я вставленная картинка сообщения. Лента держит сообщения без байтов
 * картинок, и без места чип ушёл бы в другой чат подписью «Image #1», за которой ничего нет.
 */
export type ClipboardPicture = {
  at: number
  provider: ProviderId
  conversationId: string
  messageId: string
  image: number
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const attribute = (name: string, value: unknown): string =>
  ` ${name}="${encodeURIComponent(JSON.stringify(value))}"`

/**
 * Что кладётся в text/html: описание кусков (и мест картинок, если есть) в атрибутах, читаемый
 * текст внутри. Переносы - <br>: в HTML перевод строки - пробел, и в редакторе или мессенджере
 * сообщение легло бы одним абзацем.
 */
export const tokensHtml = (
  tokens: readonly DraftToken[],
  readable: string,
  pictures: readonly ClipboardPicture[] = [],
): string =>
  `<span style="white-space:pre-wrap"${attribute(CLIPBOARD_ATTRIBUTE, tokens)}${
    pictures.length > 0 ? attribute(PICTURES_ATTRIBUTE, pictures) : ''
  }>${escapeHtml(readable).replace(/\n/g, '<br>')}</span>`

/** Куски в буфер вне события копирования (кнопка, пункт меню): текстом для чужих мест и html для поля. */
export const copyTokens = (
  tokens: readonly DraftToken[],
  plain: string,
  pictures: readonly ClipboardPicture[] = [],
): Promise<void> =>
  navigator.clipboard.write([
    new ClipboardItem({
      'text/plain': new Blob([plain], { type: 'text/plain' }),
      'text/html': new Blob([tokensHtml(tokens, plain, pictures)], { type: 'text/html' }),
    }),
  ])
