import { EDITOR_TEXT } from './field-read'
import { HIDDEN_VALUE } from './hidden-value'

/**
 * Функции страницы для отправки сообщения людям (ADR 0240): что видно на странице, что в поле
 * сообщения, что рядом с ним (вложения) и что в переписке вокруг. Исполняются в документе
 * элемента (callOn), поэтому поле во фрейме читается там, где стоит.
 */

/** Поле сообщения: textarea или редактор (contenteditable) - у чатов, почты и комментариев. */
const MESSAGE_FIELDS =
  'textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'

/** Весь видимый текст документа элемента (this) или, без элемента, главного документа. */
export const PAGE_TEXT = `function () {
  const doc = this && this.nodeType ? (this.ownerDocument || this) : document
  return doc.body ? doc.body.innerText : ''
}`

/**
 * Набран ли текст в поле сообщения рядом с элементом (this - кнопка или то, что под мышью):
 * подъём по предкам, пока предок не займёт почти всё окно. Так «Send» у набранного черновика
 * отличается от «Reply», который поле ответа только открывает.
 */
export const DRAFT_NEAR = `function () {
  const start = this.nodeType === 1 ? this : this.parentElement
  if (!start) return false
  const doc = start.ownerDocument
  const view = doc.defaultView
  const filled = (el) => {
    const text = el.tagName === 'TEXTAREA' ? el.value : el.innerText
    return Boolean(text && text.trim()) && el.getClientRects().length > 0
  }
  let node = start
  for (let depth = 0; node && node !== doc.documentElement && depth < 14; depth += 1) {
    if ((node.matches && node.matches('${MESSAGE_FIELDS}') && filled(node)) || [...node.querySelectorAll('${MESSAGE_FIELDS}')].some(filled)) return true
    if (node.getBoundingClientRect().height >= view.innerHeight * 0.75) break
    node = node.parentElement
  }
  return false
}`

/** Элемент - поле сообщения или обёртка, внутри которой оно стоит. */
export const IS_MESSAGE_FIELD = `function () {
  return this.tagName === 'TEXTAREA' || this.isContentEditable || Boolean(this.querySelector && this.querySelector('${MESSAGE_FIELDS}'))
}`

/**
 * Всё для решения перед отправкой одним вызовом (this - поле или его обёртка, button - кнопка
 * отправки или null):
 * - текст поля по строкам, как в проверке после набора, и в фокусе ли оно;
 * - область поля: общий предок поля и кнопки (без кнопки - предки, пока они ниже 45% окна) - там
 *   стоят карточки вложений: их текст и подписи (aria-label, title, alt) и картинки без имени;
 * - переписка: ближайший предок области - главная часть страницы, диалог или выше 60% окна - без
 *   самой области; список чатов сбоку туда не входит.
 *
 * Высота обёртки без своей коробки (display: contents, нулевая высота) - по её детям: у Teams в
 * такой лежат и поле, и лента, и нулевая высота сходила за «ещё область поля» - файл из старого
 * сообщения ленты считался вложением нового (ADR 0255).
 */
export const SEND_STATE = `function (button) {
  const editorText = ${EDITOR_TEXT}
  const doc = this.ownerDocument
  const view = doc.defaultView
  let el = this
  if (!(el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable)) el = this.querySelector('${MESSAGE_FIELDS}') || this
  let host = el
  if (el.isContentEditable) while (host.parentElement && host.parentElement.isContentEditable) host = host.parentElement
  const kind = el.tagName === 'TEXTAREA' ? 'textarea' : el.tagName === 'INPUT' ? 'input' : el.isContentEditable ? 'editable' : 'other'
  const text = el.dataset && el.dataset.awSecret ? '${HIDDEN_VALUE}' : kind === 'editable' ? editorText(host) : kind === 'other' ? '' : String(el.value)
  let active = doc.activeElement
  for (let depth = 0; active && active.shadowRoot && active.shadowRoot.activeElement && depth < 10; depth += 1) active = active.shadowRoot.activeElement
  const focused = Boolean(active) && (active === host || host.contains(active))
  const extent = (node, depth) => {
    const box = node.getBoundingClientRect()
    if (box.height > 0 || depth > 8) return box.height > 0 ? [box.top, box.bottom] : null
    const inner = [...node.children].map((child) => extent(child, depth + 1)).filter(Boolean)
    return inner.length ? [Math.min(...inner.map((one) => one[0])), Math.max(...inner.map((one) => one[1]))] : null
  }
  const height = (node) => { const ends = extent(node, 0); return ends ? ends[1] - ends[0] : 0 }
  let composer = null
  if (button && button.nodeType && button.ownerDocument === doc) {
    composer = host
    while (composer && !composer.contains(button)) composer = composer.parentElement
  }
  if (!composer) {
    composer = host
    while (composer.parentElement && composer.parentElement !== doc.body && height(composer.parentElement) < view.innerHeight * 0.45) composer = composer.parentElement
  }
  const isPane = (node) => /^(main|dialog)$/i.test(node.getAttribute('role') || '') || node.tagName === 'MAIN' || node.tagName === 'DIALOG' || node.getAttribute('aria-modal') === 'true' || height(node) >= view.innerHeight * 0.6
  let pane = composer.parentElement
  while (pane && pane !== doc.body && !isPane(pane)) pane = pane.parentElement
  if (!pane) pane = doc.body
  const without = (outer, inner) => {
    const whole = outer.innerText || ''
    const part = inner.innerText || ''
    return part && whole.includes(part) ? whole.replace(part, '\\n') : whole
  }
  const names = []
  let unnamed = 0
  for (const item of [...composer.querySelectorAll('*')].slice(0, 3000)) {
    if (host.contains(item)) continue
    for (const name of ['aria-label', 'title', 'alt', 'download', 'data-tooltip', 'data-filename', 'data-name']) {
      const value = item.getAttribute(name)
      if (value) names.push(value)
    }
    const src = item.getAttribute('src') || ''
    if ((item.tagName === 'IMG' || item.tagName === 'VIDEO') && /^(blob|data):/.test(src) && item.getClientRects().length) unnamed += 1
  }
  return {
    kind,
    text,
    focused,
    composer: [kind === 'editable' ? without(composer, host) : composer.innerText || '', ...names].join('\\n'),
    unnamed,
    conversation: without(pane, composer),
  }
}`
