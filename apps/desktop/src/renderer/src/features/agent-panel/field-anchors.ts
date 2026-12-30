/**
 * Опора каретки перед чипом, который начинает строку (не первую). Поле - один блок с переносами
 * «\n», а Chromium не держит каретку в начале такой строки перед нередактируемым узлом: место
 * после переноса он сдвигает за чип - и щелчок левее чипа, и каретка, поставленная кодом, и
 * набранная там буква оказывались после него (в начале поля - перед: там начало блока). Опора -
 * текстовый узел из одного пробела нулевой ширины перед таким чипом: у каретки есть буква, после
 * которой стоять. Опора - разметка поля: в куски, копию и сообщение она не попадает, стоит только
 * там, где нужна, а места до неё, которые на экране совпадают с местом после, каретка
 * перепрыгивает (snapCaret, стрелка и Backspace - field.hooks).
 */

const ANCHOR = '​'

/** Узел - опора каретки: текст ровно из пробела нулевой ширины. */
export const isAnchor = (node: Node | null | undefined): node is Text =>
  node instanceof Text && node.data === ANCHOR

/** Текст без опор: набранное в опору и опора, склеенная с соседним текстом (normalize). */
export const withoutAnchors = (text: string): string => text.replaceAll(ANCHOR, '')

/** Сосед перед узлом, не считая пустого текста и опор. */
const visibleBefore = (node: Node): Node | null => {
  let previous = node.previousSibling

  while (previous instanceof Text && withoutAnchors(previous.data) === '') {
    previous = previous.previousSibling
  }

  return previous
}

/**
 * Начинает ли чип строку, но не поле: перед ним перенос - «\n» в конце текста или элемент
 * браузера (<br>, блок). Начало поля - начало блока, там Chromium держит каретку сам.
 */
const startsInnerLine = (chip: Node, isChip: (node: Node) => boolean): boolean => {
  const previous = visibleBefore(chip)

  if (!previous) return false
  if (previous instanceof Text) return previous.data.endsWith('\n')

  return !isChip(previous)
}

/** Сосед после узла, не считая пустого текста и опор. */
const visibleAfter = (node: Node): Node | null => {
  let next = node.nextSibling

  while (next instanceof Text && withoutAnchors(next.data) === '') next = next.nextSibling

  return next
}

/**
 * Заглушка браузера: <br> между началом строки (начало поля или «\n» в конце текста) и чипом.
 * Её ставит Chromium, когда стирают последнюю букву перед чипом в начале строки: строка «пуста»,
 * и он держит её переносом. Перенос строки поля - «\n» в тексте, а этот <br> - лишняя пустая
 * строка, которую никто не набирал: чип уезжал строкой ниже.
 */
const isPlaceholderBreak = (node: Node, isChip: (node: Node) => boolean): boolean => {
  if (node.nodeName !== 'BR') return false

  const next = visibleAfter(node)
  const previous = visibleBefore(node)

  return (
    next !== null &&
    isChip(next) &&
    (previous === null || (previous instanceof Text && previous.data.endsWith('\n')))
  )
}

/**
 * Опоры поля в порядок после правки: заглушки браузера перед чипом - прочь, пробел нулевой
 * ширины из любого другого текста - прочь, лишние опоры - прочь, перед каждым чипом в начале
 * строки - ровно одна. Текст меняется удалением букв, а не заменой узла: каретка и выделение в
 * нём едут за правкой сами. Такой чип помечен data-line-start: над ним зазор, чтобы плашки строк
 * подряд (цитаты со знаком, ADR 0312) не слипались рамками (_field-chip.scss).
 */
export const anchorLineStarts = (root: HTMLElement, isChip: (node: Node) => boolean): void => {
  for (const node of Array.from(root.childNodes)) {
    if (isPlaceholderBreak(node, isChip)) node.remove()
  }

  for (const node of Array.from(root.childNodes)) {
    if (!(node instanceof Text) || node.data === ANCHOR || !node.data.includes(ANCHOR)) continue

    // С конца: удалённая буква не сдвигает те, что ещё впереди.
    for (let at = node.data.length - 1; at >= 0; at -= 1) {
      if (node.data.charAt(at) === ANCHOR) node.deleteData(at, 1)
    }

    if (node.data === '') node.remove()
  }

  for (const node of Array.from(root.childNodes)) {
    if (!isAnchor(node)) continue

    const next = node.nextSibling
    const needed = next !== null && isChip(next) && startsInnerLine(next, isChip)

    if (!needed) node.remove()
  }

  for (const node of Array.from(root.childNodes)) {
    if (!isChip(node)) continue

    const startsLine = startsInnerLine(node, isChip)

    if (node instanceof HTMLElement) node.toggleAttribute('data-line-start', startsLine)
    if (startsLine && !isAnchor(node.previousSibling)) {
      root.insertBefore(document.createTextNode(ANCHOR), node)
    }
  }
}

/**
 * Соседний ребёнок поля у границы (container, offset) в сторону side, через опоры каретки:
 * граница между детьми или на краю текста. Внутри текста - null: сосед там буква.
 */
export const neighbourAt = (
  root: HTMLElement,
  container: Node,
  offset: number,
  side: 'after' | 'before',
): Node | null => {
  const ahead = side === 'after'
  let node: Node | null | undefined = null

  if (container === root) node = root.childNodes[ahead ? offset : offset - 1]
  else if (container instanceof Text && container.parentNode === root) {
    const edge = ahead ? offset === container.length : offset === 0

    if (edge || isAnchor(container))
      node = ahead ? container.nextSibling : container.previousSibling
  }

  while (isAnchor(node)) node = ahead ? node?.nextSibling : node?.previousSibling

  return node ?? null
}

/** Опора, сразу после которой стоит свёрнутый диапазон, - каретка в начале строки перед чипом. */
export const anchorBefore = (range: Range): Text | null => {
  const { startContainer: node, startOffset: offset } = range

  if (!range.collapsed) return null
  if (isAnchor(node) && offset === 1) return node

  const previous = node.nodeType === Node.TEXT_NODE ? null : node.childNodes[offset - 1]

  return isAnchor(previous) ? previous : null
}

/**
 * Места, которые на экране - начало строки перед чипом, но не за буквой опоры: перед её буквой,
 * сразу после переноса, между детьми поля перед опорой и после неё (каретка рядом с чипом,
 * placeCaretBeside). Набранное там встало бы за чип.
 */
const strayAnchor = (range: Range): Text | null => {
  const { startContainer: node, startOffset: offset } = range

  if (isAnchor(node)) return offset === 0 ? node : null
  if (node instanceof Text) {
    return offset === node.length && isAnchor(node.nextSibling) ? node.nextSibling : null
  }

  const next = node.childNodes[offset]
  const previous = node.childNodes[offset - 1]

  return isAnchor(next) ? next : isAnchor(previous) ? previous : null
}

/** Свёрнутая каретка у опоры - за её букву: туда, где её видно и где набор встанет перед чипом. */
export const snapCaret = (root: HTMLElement): void => {
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null

  if (!selection || !range?.collapsed || !root.contains(range.startContainer)) return

  const anchor = strayAnchor(range)

  if (anchor) selection.collapse(anchor, 1)
}

/**
 * Место перед переносом, который ведёт к опоре: конец предыдущей строки. Туда уходит каретка
 * стрелкой влево из начала строки - иначе она шагнула бы на невидимую букву опоры.
 */
export const lineBreakBefore = (anchor: Text): Range | null => {
  const range = document.createRange()
  let previous = anchor.previousSibling

  while (previous instanceof Text && previous.length === 0) previous = previous.previousSibling

  if (previous instanceof Text && previous.data.endsWith('\n')) {
    range.setStart(previous, previous.length - 1)
  } else if (previous) {
    range.setStartBefore(previous)
  } else {
    return null
  }

  range.collapse(true)

  return range
}

/**
 * Backspace в начале строки перед чипом: строка встаёт к предыдущей, как у текста, - уходит
 * перенос вместе с опорой. Браузер стёр бы только невидимую опору, а поле поставило бы её снова:
 * Backspace там не делал бы ничего. Сообщается обычным событием input, как удаление чипа.
 */
export const joinLines = (root: HTMLElement, anchor: Text): void => {
  const start = lineBreakBefore(anchor)

  if (!start) return

  start.setEndAfter(anchor)
  start.deleteContents()

  // От переноса мог остаться пустой текст: на нём Chromium теряет набор иероглифа.
  const { startContainer: left } = start

  if (left instanceof Text && left.length === 0 && left.parentNode === root) {
    start.setStartBefore(left)
    left.remove()
  }

  window.getSelection()?.collapse(start.startContainer, start.startOffset)
  root.dispatchEvent(new Event('input', { bubbles: true }))
}

/**
 * Shift со стрелкой у опоры: выделение шагает через её невидимую букву сразу дальше - влево в
 * конец прежней строки, вправо через чип. Браузер тратил на букву опоры отдельное нажатие, и
 * выделение на экране не менялось. true - выделение продлено.
 */
export const extendPastAnchor = (root: HTMLElement, direction: 'backward' | 'forward'): boolean => {
  const selection = window.getSelection()
  const { focusNode, focusOffset } = selection ?? {}

  if (!selection || !focusNode || focusOffset === undefined || !root.contains(focusNode)) {
    return false
  }

  const focus = document.createRange()

  focus.setStart(focusNode, focusOffset)

  if (direction === 'backward') {
    const anchor = anchorBefore(focus)
    const to = anchor ? lineBreakBefore(anchor) : null

    if (to) selection.extend(to.startContainer, to.startOffset)

    return to !== null
  }

  const chip = strayAnchor(focus)?.nextSibling

  if (chip) selection.extend(root, Array.from(root.childNodes).indexOf(chip) + 1)

  return chip !== undefined && chip !== null
}
