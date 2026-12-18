import { fileNamesIn } from '../send-gate/send-files'
import { conversationLines } from '../send-gate/send-news'
import { BrowserError } from './browser-error'
import type { HeldTab } from './browser-sessions'
import type { Hit } from './click-check'
import { targetOf } from './frame-refs'
import type { Page } from './page'
import { callOn, nodeCdp, callOnElement, exceptionText } from './page-nodes'
import { focusedField } from './page-typing'
import { PAGE_TEXT, DRAFT_NEAR, SEND_STATE, IS_MESSAGE_FIELD } from './send-scripts'

/**
 * Что вкладка помнит для отправки сообщения людям (ADR 0240) и как это читается со страницы.
 *
 * - Снимок и картинка страницы запоминают её текст (seen): так модель прочла переписку.
 * - Первый набор в поле сообщения открывает черновик (draft): переписка тогда - то, что модель
 *   видела на последнем снимке до набора. Пока она писала ответ, могло прийти новое - send сравнит
 *   с этим, а не с моментом набора.
 * - Загрузка файла запоминает, какой файл и какой версии ушёл в поле (attached).
 */

/** Текст страницы строками и её адрес, когда его прочли. */
export type PageLines = { url: string; lines: string[] }

/** Файл, положенный в поле загрузки: путь, размер и время правки на тот момент. */
export type AttachedFile = { path: string; size: number; mtimeMs: number }

/** Текст документа элемента по ссылке или главного документа - строками. */
const pageLines = async (page: Page, ref?: string): Promise<string[]> => {
  if (ref) return conversationLines(await callOn<string>(page, ref, PAGE_TEXT))

  const result = await page.cdp<{ result?: { value?: unknown } }>('Runtime.evaluate', {
    expression: `(${PAGE_TEXT}).call(undefined)`,
    returnByValue: true,
  })

  return conversationLines(typeof result.result?.value === 'string' ? result.result.value : '')
}

/**
 * Модель увидела страницу (снимок, картинка) - запомнить её текст. Страница не ответила - не
 * беда: черновик возьмёт текст в момент набора.
 */
export const rememberSeen = async (page: Page): Promise<void> => {
  try {
    page.tab.seen = { url: page.tab.url, lines: await pageLines(page) }
  } catch (error) {
    if (error instanceof BrowserError && (error.code === 'aborted' || error.code === 'stopped'))
      throw error
  }
}

/**
 * После набора в поле: если это поле сообщения и черновика ещё нет - открыть его. Переписка
 * черновика - последний снимок модели, если он того же адреса и поле в главном документе; иначе -
 * текст документа поля сейчас.
 */
export const markDraft = async (page: Page, ref: string | undefined): Promise<void> => {
  const { tab } = page

  if (tab.draft) return

  const field = await focusedField(page, ref)

  if (field.kind !== 'editable' && field.kind !== 'textarea') return

  const isMain = !ref || page.elementOf(ref).frame.id === ''
  const seen = tab.seen

  tab.draft =
    seen && isMain && seen.url === tab.url
      ? seen
      : { url: tab.url, lines: await pageLines(page, ref) }
}

/** Сообщение ушло или черновик больше не тот: забыть его и приложенные файлы. */
export const forgetDraft = (tab: HeldTab): void => {
  tab.draft = undefined
  tab.attachedFiles = undefined
}

/** Что send видит прямо перед нажатием. */
export type SendState = {
  kind: string
  text: string
  focused: boolean
  /** Имена файлов у поля. */
  shownFiles: string[]
  unnamed: number
  /** Переписка вокруг поля строками, без него и его вложений. */
  conversation: string[]
}

type RawState = {
  kind: string
  text: string
  focused: boolean
  composer: string
  unnamed: number
  conversation: string
}

type CallResult = {
  result?: { value?: unknown }
  exceptionDetails?: Parameters<typeof exceptionText>[0]
}

/**
 * Прочитать поле, его область и переписку одним вызовом страницы. Кнопка передаётся самим узлом:
 * по ней видно, где кончается область поля. Кнопка в другом документе, чем поле, - без неё.
 */
export const readSendState = async (
  page: Page,
  field: string,
  button: string | undefined,
): Promise<SendState> => {
  const fieldFrame = page.elementOf(field).frame
  const sameDoc = button !== undefined && page.elementOf(button).frame === fieldFrame
  const resolve = (ref: string) =>
    nodeCdp<{ object?: { objectId?: string } }>(page, ref, 'DOM.resolveNode').then(
      (answer) => answer.object?.objectId,
    )
  const fieldId = await resolve(field)
  const buttonId = sameDoc ? await resolve(button) : undefined

  if (!fieldId) {
    throw new BrowserError(
      'bad-request',
      `Element ${field} is gone from the page. Take a new snapshot.`,
    )
  }

  const call = await page.cdp<CallResult>(
    'Runtime.callFunctionOn',
    {
      objectId: fieldId,
      functionDeclaration: SEND_STATE,
      arguments: [buttonId ? { objectId: buttonId } : { value: null }],
      returnByValue: true,
    },
    { frame: targetOf(fieldFrame) },
  )

  if (call.exceptionDetails) throw new BrowserError('cdp', exceptionText(call.exceptionDetails))

  const raw = call.result?.value as RawState

  return {
    kind: raw.kind,
    text: raw.text,
    focused: raw.focused,
    shownFiles: fileNamesIn(raw.composer),
    unnamed: raw.unnamed,
    conversation: conversationLines(raw.conversation),
  }
}

/** Набран ли текст в поле сообщения рядом с тем, что под мышью (кнопка «Send», «Reply»). */
export const isDraftNear = (page: Page, hit: Hit): Promise<boolean> =>
  callOnElement<boolean>(
    page,
    { node: hit.node, frame: { id: 'hit', target: hit.target ?? null, parent: null, owner: null } },
    'hit',
    DRAFT_NEAR,
  ).catch(() => false)

/** Набран ли текст в поле сообщения с фокусом: Enter там отправил бы его. */
export const hasFocusedDraft = async (page: Page): Promise<boolean> => {
  const field = await focusedField(page, undefined)

  return (field.kind === 'editable' || field.kind === 'textarea') && field.text.trim() !== ''
}

/** Элемент по ссылке - поле сообщения или обёртка с ним внутри. */
export const isMessageField = (page: Page, ref: string): Promise<boolean> =>
  callOn<boolean>(page, ref, IS_MESSAGE_FIELD)
