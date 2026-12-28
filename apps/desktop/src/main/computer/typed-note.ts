import { isMultiline } from '../browser/typed-lines'

/**
 * Что сказать модели о наборе. Без Return она сверяет набранное по снимку: сообщение людям не уходит
 * вслепую (ADR 0095, 0240).
 */
export const typedNote = (text: string, submit: boolean): string => {
  if (submit) return `Typed ${text.length} characters and pressed Return.`

  const lines = isMultiline(text) ? '; line breaks went in as Shift+Return' : ''

  return `Typed ${text.length} characters${lines}. Check the field in this screenshot: the text, the lines, the right chat. A message to people goes only with send, after the user approves this text.`
}
