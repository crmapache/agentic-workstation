import type { AxNode } from './ax-snapshot'
import { BrowserError } from './browser-error'
import { elementLabel } from './expect-label'
import { targetOf, MAIN_FRAME } from './frame-refs'
import type { SnapshotFrame } from './frame-refs'
import type { Page } from './page'
import { openDocument } from './page-documents'
import { callOn, nodeCdp, callOnHandle, exceptionText } from './page-nodes'
import type { RemoteObject } from './page-nodes'
import { noteScript, scriptNote } from './page-point'
import { SCRIPTED_NOTE, watchScripted } from './page-scripted'

/**
 * Выражение модели в странице (evaluate, ADR 0040) - чтобы прочесть и посчитать. Значение приходит
 * JSON. Элемент страницы в ответе - ссылкой, как в снимке (ADR 0301): модель искала его скриптом,
 * чтобы нажать, и раньше брала его координаты - они в CSS-пикселях и устаревали, пока ехала мышь.
 */

/** Результат выражения длиннее - обрезается: модели нужен смысл, а не мегабайты. */
const EVALUATE_MAX = 20_000

/** Столько элементов в ответе получают ссылку: за каждой - вопросы к Chrome. */
const ELEMENTS_MAX = 50

/** Хендлы ответа живут до конца вызова: страница не должна держать их вечно. */
const HANDLES = 'agentic-workstation-evaluate'

/** Знак элемента в JSON ответа: на его место встаёт ссылка. Со страницы такой строки не бывает. */
const MARK = '\u0001element:'

/**
 * Функция страницы на ответе выражения (this): есть ли в нём элементы. Смотрит простые объекты,
 * списки и NodeList не глубже четырёх уровней: в чужих объектах (window, модель сайта) - геттеры, а
 * элементов, найденных моделью, там нет. Нет элементов - само значение, как его отдал бы Chrome.
 */
const FIND = `
  const isNode = (value) => !!value && typeof value === 'object' && typeof value.nodeType === 'number' && typeof value.nodeName === 'string'
  const isList = (value) => Array.isArray(value) || /^(NodeList|HTMLCollection|RadioNodeList)$/.test(value.constructor && value.constructor.name)
  const isPlain = (value) => { const proto = Object.getPrototypeOf(value); return proto === null || Object.getPrototypeOf(proto) === null }
  const nodes = []
  const walk = (value, depth) => {
    if (!value || typeof value !== 'object') return value
    if (isNode(value)) {
      if (nodes.length >= ${ELEMENTS_MAX}) return '(one more element)'
      nodes.push(value)
      return '${MARK}' + (nodes.length - 1)
    }
    if (depth > 4) return value
    if (isList(value)) return Array.from(value, (item) => walk(item, depth + 1))
    if (!isPlain(value)) return value
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, walk(item, depth + 1)]))
  }`

const VALUE = `function () {${FIND}
  try { walk(this, 0) } catch (error) { nodes.length = 0 }
  return nodes.length ? { elements: true } : { elements: false, value: this }
}`

/** Ответ с элементами: JSON со знаками на их местах, за ним - сами элементы. */
const ELEMENTS = `function () {${FIND}
  const json = JSON.stringify(walk(this, 0), null, 2)
  return [json, ...nodes]
}`

const valueText = (value: unknown): string =>
  clipped(value === undefined ? 'undefined' : JSON.stringify(value, null, 2))

const clipped = (text: string): string =>
  text.length > EVALUATE_MAX ? `${text.slice(0, EVALUATE_MAX)}… (cut)` : text

type Property = { name: string; value?: RemoteObject }

/** Элемент словами снимка и его ссылка: `button "Buy" [ref=e7]`. */
const elementText = async (page: Page, objectId: string, frame: SnapshotFrame): Promise<string> => {
  const session = { frame: targetOf(frame) }
  const { node } = await page.cdp<{ node: { backendNodeId: number; nodeName: string } }>(
    'DOM.describeNode',
    { objectId },
    session,
  )
  const { nodes = [] } = await page
    .cdp<{ nodes?: AxNode[] }>(
      'Accessibility.getPartialAXTree',
      { backendNodeId: node.backendNodeId, fetchRelatives: false },
      session,
    )
    .catch((error: unknown) => {
      if (error instanceof BrowserError && error.code === 'cdp') return { nodes: [] }

      throw error
    })
  const named = nodes.find((item) => !item.ignored)
  const role = named?.role?.value
  const name = named?.name?.value
  const label = elementLabel(
    typeof role === 'string' && role !== 'generic' ? role : node.nodeName.toLowerCase(),
    typeof name === 'string' ? name : '',
  )

  return `${label} [ref=${page.tab.refs.refOf(frame.id, node.backendNodeId)}]`
}

/** Ответ с элементами: на их местах - ссылки; один элемент или список элементов - строками. */
const elementsText = async (
  page: Page,
  objectId: string,
  frame: SnapshotFrame,
): Promise<string> => {
  await openDocument(page)

  const packed = await callOnHandle(page, frame, objectId, ELEMENTS, { group: HANDLES })
  const { result = [] } = await page.cdp<{ result?: Property[] }>(
    'Runtime.getProperties',
    { objectId: packed.objectId, ownProperties: true },
    { frame: targetOf(frame) },
  )
  const items = result
    .filter(({ name }) => /^\d+$/.test(name))
    .sort((a, b) => Number(a.name) - Number(b.name))
    .map(({ value }) => value)
  const json = items[0]?.value
  const labels = await Promise.all(
    items.slice(1).map((item) => elementText(page, item?.objectId ?? '', frame)),
  )
  const filled = (typeof json === 'string' ? json : '').replace(
    new RegExp(`"${JSON.stringify(MARK).slice(1, -1).replace(/\\/g, '\\\\')}(\\d+)"`, 'g'),
    (_, index: string) => labels[Number(index)] ?? 'null',
  )

  return clipped(filled)
}

/** Ответ страницы словами: простое значение - как есть, объект - JSON, элементы - ссылками. */
const answerText = async (
  page: Page,
  answer: RemoteObject,
  frame: SnapshotFrame,
): Promise<string> => {
  if (!answer.objectId) return valueText('value' in answer ? answer.value : answer.description)

  const plain = await callOnHandle(page, frame, answer.objectId, VALUE, { byValue: true })
  const found = plain.value as { elements: boolean; value?: unknown }

  return found.elements
    ? elementsText(page, answer.objectId, frame)
    : valueText(found.value ?? answer.description)
}

/** Ответ выражения: текст и что модели о нём знать. */
export type Evaluated = { text: string; notes: string[] }

/**
 * Выражение JS в странице; с элементом - функция `(element) => …`, ей передаётся элемент по
 * ссылке. Промис дожидается. Заодно считается, нажимал ли и вводил ли что-то сам скрипт
 * (page-scripted.ts): так модель узнаёт, что действовала мимо руки.
 */
export const evaluate = async (
  page: Page,
  expression: string,
  ref?: string,
): Promise<Evaluated> => {
  const scripted = await watchScripted(page, ref)

  try {
    const text = await run(page, expression, ref)
    const note = noteScript(page, expression, text) ? await scriptNote(page) : null

    return {
      text,
      notes: [...((await scripted()) ? [SCRIPTED_NOTE] : []), ...(note ? [note] : [])],
    }
  } catch (error) {
    await scripted()

    throw error
  } finally {
    const frame = ref ? page.tab.refs.element(ref)?.frame : undefined

    await page
      .cdp(
        'Runtime.releaseObjectGroup',
        { objectGroup: HANDLES },
        { frame: frame && targetOf(frame) },
      )
      .catch(() => undefined)
  }
}

const run = async (page: Page, expression: string, ref?: string): Promise<string> => {
  if (ref) {
    const { frame } = page.elementOf(ref)

    // Элемент ещё в документе? Иначе функция молча отработала бы на обрывке старой разметки.
    await callOn(page, ref, 'function () { return true }')

    const { object } = await nodeCdp<{ object: RemoteObject }>(page, ref, 'DOM.resolveNode', {
      objectGroup: HANDLES,
    })
    const answer = await callOnHandle(
      page,
      frame,
      object.objectId ?? '',
      `function () { return (${expression})(this) }`,
      { group: HANDLES },
    )

    return answerText(page, answer, frame)
  }

  const { result, exceptionDetails } = await page.cdp<{
    result?: RemoteObject
    exceptionDetails?: Parameters<typeof exceptionText>[0]
  }>('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    userGesture: true,
    objectGroup: HANDLES,
  })

  if (exceptionDetails) throw new BrowserError('cdp', exceptionText(exceptionDetails))

  return result ? answerText(page, result, MAIN_FRAME) : 'undefined'
}
