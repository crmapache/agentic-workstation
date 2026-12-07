import { neighbourAt } from './field-anchors'
import type { ChipOf } from './field-dom'

/**
 * Мышь в поле ввода. Chromium на macOS ставит каретку в самое начало текста, если нажать выше
 * первой строки, где бы по горизонтали ни нажали (так ведёт себя и NSTextView). Выше первой
 * строки в поле - его верхний отступ, полоса под рамкой: в неё попадают, целясь в конец первой
 * строки, и вставка или диктовка вставала в начало черновика. Такое нажатие поле берёт себе и
 * ставит каретку на первую строку под курсором.
 */

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** Верх первой строки - край содержимого поля с учётом прокрутки. */
const contentTop = (root: HTMLElement): number =>
  root.getBoundingClientRect().top +
  root.clientTop +
  parseFloat(getComputedStyle(root).paddingTop || '0') -
  root.scrollTop

/** Ребёнок поля, внутри которого лежит узел; сам корень - null. */
const childOf = (root: HTMLElement, node: Node): Node | null => {
  let current: Node | null = node

  while (current && current.parentNode !== root) current = current.parentNode

  return current
}

/**
 * Каретка под точкой - в координатах поля. Чип неделим: точка над ним встаёт с ближней
 * стороны чипа, а не внутрь его подписи. Точка не над полем - null.
 */
export const caretAtPoint = (
  root: HTMLElement,
  x: number,
  y: number,
  chipOf: ChipOf,
): Range | null => {
  const position = document.caretPositionFromPoint(x, y)

  if (!position || !root.contains(position.offsetNode)) return null

  const range = document.createRange()
  const node = position.offsetNode
  const child = node === root ? null : childOf(root, node)

  if (child instanceof HTMLElement && chipOf(child)) {
    const box = child.getBoundingClientRect()

    if (x < box.left + box.width / 2) range.setStartBefore(child)
    else range.setStartAfter(child)
  } else {
    range.setStart(node, position.offset)
  }

  range.collapse(true)

  return range
}

/**
 * Нажатие выше первой строки - место на первой строке под курсором. Ниже - null: строку,
 * пустое место под текстом (каретка в конец) и пустое поле браузер ставит правильно сам.
 */
export const caretAboveFirstLine = (
  root: HTMLElement,
  x: number,
  y: number,
  chipOf: ChipOf,
): Range | null => {
  const top = contentTop(root)

  if (y >= top || root.childNodes.length === 0) return null

  const lineHeight = parseFloat(getComputedStyle(root).lineHeight)
  const firstLine = top + (Number.isFinite(lineHeight) ? lineHeight / 2 : 1)

  return caretAtPoint(root, x, firstLine, chipOf)
}

/** Чип поля, по которому нажали (target - где угодно внутри его плашки); мимо чипа - null. */
export const chipUnder = (
  root: HTMLElement,
  target: EventTarget | null,
  chipOf: ChipOf,
): HTMLElement | null => {
  const child = target instanceof Node && target !== root ? childOf(root, target) : null

  return child instanceof HTMLElement && chipOf(child) ? child : null
}

/** Края чипа в координатах поля: перед ним и после него. */
const chipEdges = (chip: HTMLElement) => {
  const before = document.createRange()
  const after = document.createRange()

  before.setStartBefore(chip)
  after.setStartAfter(chip)

  return { before, after }
}

/**
 * Нажатие по чипу выделяет его целиком, как обычное выделение: подсвечен, Backspace и Delete
 * убирают его, буква встаёт на его место, ⌘C копирует. Shift тянет выделение от прежнего начала
 * через весь чип, как по тексту. Свои нажатие и каретку браузер на нередактируемом узле ставит
 * мимо: в неактивном поле - вовсе никуда, и фокус возвращал каретку на старое место.
 */
export const pickChip = (root: HTMLElement, chip: HTMLElement, extend: boolean): void => {
  const selection = window.getSelection()

  if (!selection) return

  const { before, after } = chipEdges(chip)
  const anchorNode = selection.anchorNode

  if (extend && anchorNode && root.contains(anchorNode)) {
    const origin = document.createRange()

    origin.setStart(anchorNode, selection.anchorOffset)

    const far = origin.compareBoundaryPoints(Range.START_TO_START, before) <= 0 ? after : before

    selection.extend(far.startContainer, far.startOffset)

    return
  }

  selection.setBaseAndExtent(
    before.startContainer,
    before.startOffset,
    after.endContainer,
    after.endOffset,
  )
}

/** Выделение - ровно один чип и ничего больше (нажали по нему); иначе null. */
export const pickedChip = (root: HTMLElement, chipOf: ChipOf): HTMLElement | null => {
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null

  if (!range || range.collapsed || !root.contains(range.commonAncestorContainer)) return null

  const first = neighbourAt(root, range.startContainer, range.startOffset, 'after')
  const last = neighbourAt(root, range.endContainer, range.endOffset, 'before')

  return first === last && first instanceof HTMLElement && chipOf(first) ? first : null
}

/**
 * Протяжка выделения от нажатия, которое поле взяло себе: отменённое нажатие браузер не
 * тянет. Точка за краем поля прижимается к нему и прокручивает его, как у браузера; выше
 * первой строки выделение доходит до начала текста - это уже выделение, а не каретка.
 * Протяжка от чипа (pinned) держит его в выделении целиком, в какую сторону ни тянуть.
 */
export const dragSelection = (
  root: HTMLElement,
  chipOf: ChipOf,
  pinned: HTMLElement | null = null,
): void => {
  const stop = () => {
    document.removeEventListener('mousemove', move)
    document.removeEventListener('mouseup', stop)
  }

  const move = (event: MouseEvent) => {
    if ((event.buttons & 1) === 0) return stop()

    const box = root.getBoundingClientRect()

    if (event.clientY > box.bottom) root.scrollTop += event.clientY - box.bottom
    else if (event.clientY < box.top) root.scrollTop -= box.top - event.clientY

    const x = clamp(event.clientX, box.left, box.right - 1)
    const y = clamp(event.clientY, box.top, box.bottom - 1)
    const caret = caretAtPoint(root, x, y, chipOf)
    const selection = window.getSelection()

    if (!caret || !selection) return
    if (!pinned) return selection.extend(caret.startContainer, caret.startOffset)

    // От чипа: начало - его дальний от точки край, конец - точка.
    const { before, after } = chipEdges(pinned)
    const ahead = caret.compareBoundaryPoints(Range.START_TO_START, before) > 0
    const base = ahead ? before : after
    const end =
      ahead && caret.compareBoundaryPoints(Range.START_TO_START, after) < 0 ? after : caret

    selection.setBaseAndExtent(
      base.startContainer,
      base.startOffset,
      end.startContainer,
      end.startOffset,
    )
  }

  document.addEventListener('mousemove', move)
  document.addEventListener('mouseup', stop)
}
