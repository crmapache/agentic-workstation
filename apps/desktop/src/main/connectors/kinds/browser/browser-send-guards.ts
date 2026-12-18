import { BrowserError } from '../../../browser/browser-error'
import type { Hit } from '../../../browser/click-check'
import { hitLabel } from '../../../browser/click-check'
import type { Page } from '../../../browser/page'
import { isDraftNear, isMessageField, hasFocusedDraft } from '../../../browser/page-send'
import { focusedField } from '../../../browser/page-typing'
import { isSendLabel, sendKeyRefused, sendClickRefused } from '../../../send-gate/send-labels'

/**
 * Обычные инструменты Browser не отправляют сообщение людям (ADR 0240): это делает только send,
 * сверив перед нажатием текст, вложения и переписку. Здесь - три пути в обход, которые
 * закрываются: клик по «Send» у набранного черновика, Enter в поле сообщения с текстом и type с
 * submit в поле сообщения. Цепочка steps зовёт те же инструменты и получает те же отказы.
 */

/**
 * Последнее слово перед нажатием обычного клика: под мышью кнопка отправки, а рядом набран
 * текст - не нажимать.
 */
export const refuseSendClick =
  (page: Page) =>
  async (hit: Hit | null): Promise<void> => {
    if (!hit || !isSendLabel(hit.name)) return

    if (await isDraftNear(page, hit)) {
      throw new BrowserError(
        'bad-request',
        `${sendClickRefused(hitLabel(hit))} Nothing was clicked.`,
      )
    }
  }

/** Клавиша, которая в чате отправляет набранное: Enter с любыми модификаторами, кроме Shift. */
const SENDS_BY_KEY = /^(?:(?:Control|Meta|ControlOrMeta|Alt)\+)*(?:Enter|NumpadEnter)$/i

/** Сочетания, которые отправили бы набранное в поле сообщения с фокусом. */
export const refuseSendKeys = async (page: Page, keys: readonly string[]): Promise<void> => {
  const sending = keys.find((key) => SENDS_BY_KEY.test(key))

  if (sending && (await hasFocusedDraft(page))) {
    throw new BrowserError('bad-request', `${sendKeyRefused(sending)} Nothing was pressed.`)
  }
}

/** Фокус в поле сообщения, пусть и пустом. */
const isFocusedMessageField = async (page: Page): Promise<boolean> => {
  const field = await focusedField(page, undefined)

  return field.kind === 'editable' || field.kind === 'textarea'
}

/** submit в поле сообщения - отправка набранного одним слепым вызовом. */
export const refuseSendSubmit = async (page: Page, ref: string | undefined): Promise<void> => {
  const isMessage = ref ? await isMessageField(page, ref) : await isFocusedMessageField(page)

  if (isMessage) {
    throw new BrowserError(
      'bad-request',
      'submit would send this message to other people in one blind step. Type it without submit, then send it with the send tool after the user approves the text.',
    )
  }
}
