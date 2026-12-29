import { BrowserError } from './browser-error'
import type { HeldTab } from './browser-sessions'
import { HIDDEN_VALUE } from './hidden-value'
import type { Page } from './page'
import { callOn } from './page-nodes'

/**
 * Поля страницы, в которых лежит секрет хранилища (ADR 0306). Пока он там, скрипт модели на
 * странице не запускается, а снимок печатает на его месте •••: дерево доступности отдаёт значение
 * поля под точками открытым текстом, а маска шлюза не узнаёт ни обрывок, ни короткий PIN.
 *
 * Знают о поле двое. Метка в самом документе переживает Stop, finish и новый take - её увидит и
 * другой чат. Ссылки на поля помнит вкладка разговора: метку в поле пароля (type=password) не
 * ставим - его и так не видно, а страница входа не должна меняться. Поле опустело, ушло со страницы
 * или загрузился новый документ - секрета в нём нет, и запрет кончился сам.
 */

/** Метка в разметке: dataset.awSecret. */
const MARKED = '[data-aw-secret]'

/** Тело функции страницы: снять с поля el метку и точки. */
export const UNMARK = `(el) => {
  el.removeAttribute('data-aw-secret')
  el.style.removeProperty('-webkit-text-security')
}`

/** Тело функции страницы: метка и точки вместо букв - и на снимке экрана, и на экране человека. */
export const MARK = `(el) => {
  el.style.setProperty('-webkit-text-security', 'disc', 'important')
  el.dataset.awSecret = '1'
}`

/** Пометить поле до набора: оборванный набор иначе оставил бы начало секрета на виду. */
export const markField = (page: Page, ref: string): Promise<unknown> =>
  callOn(page, ref, `function () { (${MARK})(this) }`)

/**
 * Значения помеченных полей страницы и её фреймов с того же сайта. С пустых метка и точки уходят,
 * если clean: пока секрет набирают, поле тоже бывает пустым.
 */
const MARKED_VALUES = `(clean) => {
  const values = []
  const scan = (doc) => {
    for (const el of doc.querySelectorAll('${MARKED}')) {
      if (el.value) values.push(String(el.value))
      else if (clean) (${UNMARK})(el)
    }
    for (const frame of doc.querySelectorAll('iframe, frame')) {
      let inner = null
      try { inner = frame.contentDocument } catch (error) { inner = null }
      if (inner) scan(inner)
    }
  }
  scan(document)
  return values
}`

const isTyping = (tab: HeldTab): boolean => (tab.secretTyping ?? 0) > 0

/** Работа, которая кладёт секрет в поле ref: пока она идёт, запрет безусловный. */
export const whileTyping = async <T>(
  page: Page,
  ref: string,
  work: () => Promise<T>,
): Promise<T> => {
  const { tab } = page

  tab.secretTyping = (tab.secretTyping ?? 0) + 1
  ;(tab.secretRefs ??= new Set()).add(ref)

  try {
    return await work()
  } finally {
    tab.secretTyping -= 1
  }
}

/** Значение поля по ссылке; поля больше нет (ушло, сменился документ) - пусто. */
const valueOf = async (page: Page, ref: string): Promise<string> => {
  try {
    return await callOn<string>(page, ref, `function () { return String(this.value ?? '') }`)
  } catch (error) {
    if (error instanceof BrowserError && error.code === 'bad-request') return ''

    throw error
  }
}

/** Секреты, которые сейчас лежат в полях страницы. */
const secretValues = async (page: Page): Promise<string[]> => {
  const { tab } = page
  const { result } = await page.cdp<{ result?: { value?: unknown } }>('Runtime.evaluate', {
    expression: `(${MARKED_VALUES})(${String(!isTyping(tab))})`,
    returnByValue: true,
  })
  const values = Array.isArray(result?.value) ? result.value.map(String) : []

  for (const ref of tab.secretRefs ?? []) {
    const value = await valueOf(page, ref)

    if (value) values.push(value)
    else if (!isTyping(tab)) tab.secretRefs?.delete(ref)
  }

  return values
}

/** Скрипт модели на странице, где лежит секрет, - отказ. */
export const refuseScriptNearSecret = async (page: Page): Promise<void> => {
  if (!isTyping(page.tab) && !(await secretValues(page)).length) return

  throw new BrowserError(
    'bad-request',
    'A vault secret is in a field of this page, so scripts are off here until that field is empty or gone. Read the page with snapshot or screenshot. Is the secret not needed there any more - clear the field: type an empty text into it.',
  )
}

/** Как снимок сравнивает текст: пробелы в нём уже сжаты. */
const squeezed = (text: string): string => text.replace(/\s+/g, ' ').trim()

/**
 * Чем снимок прячет секреты; прятать нечего - null. Зовётся после чтения дерева: метка, снятая до
 * него, не знала бы о поле, в которое печатают прямо сейчас. Набор шёл рядом - дерево видело лишь
 * начало нынешнего значения, поэтому тогда прячется и оно.
 */
export const secretHider = async (
  page: Page,
  wasTyping: boolean,
): Promise<((text: string) => string) | null> => {
  const secrets = (await secretValues(page)).map(squeezed).filter(Boolean)

  if (!secrets.length) return null

  const partial = wasTyping || isTyping(page.tab)

  return (text) =>
    text && secrets.some((secret) => (partial ? secret.startsWith(text) : secret === text))
      ? HIDDEN_VALUE
      : text
}

export const isTypingSecret = (page: Page): boolean => isTyping(page.tab)
