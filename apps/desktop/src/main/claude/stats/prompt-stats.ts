import type { MessageDraft } from '@shared/claude-draft'

/** Что сообщение человека даёт дню: вложения, цитаты и встроенная команда в начале. */
export type PromptFigures = { attachments: number; quotes: number; slash: string | null }

/** Имя команды в начале сообщения: «/compact» - compact. */
export const slashCommandOf = (text: string): string | null => {
  const trimmed = text.trimStart()

  if (!trimmed.startsWith('/')) return null

  const name = (trimmed.slice(1).split(/\s/)[0] ?? '').toLowerCase()

  return name || null
}

/**
 * Вложения и цитаты сообщения. Картинка с байтами едет вложением (images) и считается там;
 * её чип - та же картинка, второй раз её не считать. Файл, папка и картинка без байтов
 * (выбрана в диалоге, вернулась из истории) едут путём - их считают чипы. Цитата ответа
 * над полем и кусок из редактора - то, что человек перенёс в сообщение.
 */
export const promptFigures = (
  text: string,
  images: number,
  draft: MessageDraft | undefined,
): PromptFigures => {
  let attachments = images
  let quotes = draft?.quotes.length ?? 0

  for (const token of draft?.tokens ?? []) {
    if (token.kind !== 'chip') continue

    const { kind, data } = token.chip

    if (kind === 'file' || kind === 'dir' || (kind === 'img' && !data)) attachments += 1
    if (kind === 'quote' || kind === 'ref') quotes += 1
  }

  return { attachments, quotes, slash: slashCommandOf(text) }
}
