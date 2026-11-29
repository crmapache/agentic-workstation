import type { FilePlace } from '../../../state/selection.store'
import type { LineSpan, PreviewMenuTarget } from './PreviewContextMenu.types'

/** Сколько знаков начала и конца выделения искать в строках исходника. */
const PROBE_CHARS = 24

/** Метки строк исходника в листе (markdown-html.utils.ts): перед каждым блоком верхнего уровня. */
const LINE_MARK = '[data-line]'

/**
 * Текст для сравнения листа с исходником: без значков разметки и без пробелов вовсе - разметка
 * в исходнике сдвигает пробелы («под `user1`.» на листе - «под user1.»).
 */
const normalized = (text: string): string => text.replace(/[*_~`|\s]/g, '').toLowerCase()

/**
 * Строка исходника как текст на листе: без меток заголовка, цитаты, списка и задачи, без
 * разметки внутри строки (ссылка - её подпись, код и выделение - без значков, HTML - без тегов).
 * Так начало выделения на листе находится в строке, где оно написано.
 */
export const plainLine = (line: string): string =>
  normalized(
    line
      .replace(/^\s*(?:(?:#{1,6}|[-*+]|\d+[.)])\s+|\[[ xX]\]\s+|>\s?)+/, '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, ''),
  )

/** Где искать: строки блока без пустых в конце (метка следующего блока стоит после них). */
const trimmedSpan = (lines: readonly string[], span: LineSpan): LineSpan => {
  let to = Math.min(span.to, lines.length)

  while (to > span.from && !lines[to - 1]?.trim()) to -= 1

  return { from: span.from, to }
}

const findLine = (
  lines: readonly string[],
  span: LineSpan,
  probe: string,
  fromEnd: boolean,
): number | null => {
  if (!probe) return null

  for (let step = 0; step <= span.to - span.from; step += 1) {
    const line = fromEnd ? span.to - step : span.from + step

    if (plainLine(lines[line - 1] ?? '').includes(probe)) return line
  }

  return null
}

/**
 * Строки исходника под выделением на листе. Метки дают только блоки (список, таблица, абзац
 * целиком): внутри блока начало выделения ищется по его первым знакам, конец - по последним.
 * Не нашлось (текст листа не совпал с исходником) - блок целиком: лишняя строка лучше чужой.
 */
export const selectedLines = (
  lines: readonly string[],
  first: LineSpan,
  last: LineSpan,
  selected: string,
): LineSpan => {
  const parts = selected.split('\n').map(normalized).filter(Boolean)
  const head = (parts[0] ?? '').slice(0, PROBE_CHARS)
  const tail = (parts.at(-1) ?? '').slice(-PROBE_CHARS)
  const start = trimmedSpan(lines, first)
  const from = findLine(lines, start, head, false) ?? start.from
  const end = trimmedSpan(lines, { from: Math.max(from, last.from), to: last.to })
  const to = findLine(lines, end, tail, true) ?? end.to

  return { from, to: Math.max(from, to) }
}

/**
 * Строки блока, который начинается строкой line: до метки следующего блока. Метки идут по
 * возрастанию; за последней блок тянется до конца файла.
 */
export const blockSpan = (line: number, marks: readonly number[], lineCount: number): LineSpan => {
  const next = marks.find((mark) => mark > line)

  return { from: line, to: Math.max(line, (next ?? lineCount + 1) - 1) }
}

/** Последняя метка строки внутри элемента: у блока HTML (`<details>`) их бывает несколько. */
const lastMarkIn = (element: Element): Element | null =>
  element.matches(LINE_MARK)
    ? element
    : (Array.from(element.querySelectorAll(LINE_MARK)).at(-1) ?? null)

/**
 * Строка исходника, с которой начинается блок листа, где лежит узел: ближайшая метка перед
 * ним - среди соседей, потом среди соседей его родителей, до самого листа.
 */
export const lineOfNode = (node: Node, sheet: Element): number | null => {
  for (
    let current: Node | null = node;
    current && current !== sheet;
    current = current.parentNode
  ) {
    for (let sibling = current.previousSibling; sibling; sibling = sibling.previousSibling) {
      const mark = sibling instanceof Element ? lastMarkIn(sibling) : null

      if (mark) return Number(mark.getAttribute('data-line'))
    }
  }

  return null
}

/** Номера строк всех меток листа - по порядку. */
export const markLines = (sheet: Element): number[] =>
  Array.from(sheet.querySelectorAll(LINE_MARK), (mark) => Number(mark.getAttribute('data-line')))

/** Код блока как есть (`data-code` у PreviewCode), а не склеенные строки подсветки. */
const codeOf = (block: Element | null): string | null =>
  block ? (block.getAttribute('data-code') ?? block.textContent) : null

/**
 * Узел, где выделение правда кончается. Тройной клик по абзацу ставит конец в начало следующего
 * блока (смещение 0): от того блока не выделено ничего, и строки ушли бы в него.
 */
const lastSelectedNode = (range: Range): Node => {
  if (range.endOffset > 0 || range.endContainer === range.startContainer) {
    return range.endContainer
  }

  let node: Node = range.endContainer

  while (!node.previousSibling && node.parentNode) node = node.parentNode

  let previous = node.previousSibling ?? node

  while (previous.lastChild) previous = previous.lastChild

  return previous
}

/** Выделение на листе - текстом и строками исходника под ним; нет выделения - null. */
const selectionIn = (sheet: Element, lines: readonly string[]): PreviewMenuTarget['selection'] => {
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  const text = selection?.toString() ?? ''

  if (!range || !text.trim() || !sheet.contains(range.commonAncestorContainer)) return null

  const marks = markLines(sheet)
  const first = lineOfNode(range.startContainer, sheet) ?? marks[0] ?? 1
  const last = lineOfNode(lastSelectedNode(range), sheet) ?? marks.at(-1) ?? first

  return {
    text,
    lines: selectedLines(
      lines,
      blockSpan(first, marks, lines.length),
      blockSpan(last, marks, lines.length),
      text,
    ),
  }
}

/**
 * Что под мышью в момент правого клика по листу: точка от угла просмотра, выделение, строка
 * блока, ссылка (`data-href` у PreviewLink) и блок кода. Снимается сразу: меню заберёт фокус.
 */
export const previewTarget = (
  event: { clientX: number; clientY: number; target: EventTarget | null },
  frame: Element,
  sheet: Element,
  lines: readonly string[],
): PreviewMenuTarget => {
  const box = frame.getBoundingClientRect()
  const under = event.target instanceof Element ? event.target : null

  return {
    at: { x: event.clientX - box.left, y: event.clientY - box.top },
    selection: selectionIn(sheet, lines),
    line: under ? lineOfNode(under, sheet) : null,
    link: under?.closest('[data-href]')?.getAttribute('data-href') ?? null,
    code: codeOf(under?.closest('pre') ?? null),
  }
}

/**
 * Куда в коде ведёт «Show in Editor»: строки выделения (в одной строке - ещё и сам текст, если
 * он там написан так же), без выделения - начало блока под мышью.
 */
export const editorPlace = (target: PreviewMenuTarget): FilePlace => {
  const { selection } = target

  if (!selection) return { line: target.line ?? 1 }

  const { from, to } = selection.lines
  const text = selection.text.trim()

  return from === to && !text.includes('\n')
    ? { line: from, find: text }
    : { line: from, endLine: to }
}
