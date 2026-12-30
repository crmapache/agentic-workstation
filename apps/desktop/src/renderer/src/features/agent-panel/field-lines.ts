import { withoutAnchors } from './field-anchors'
import { caretInText, insertAtRange } from './field-dom'

/**
 * Строки поля ввода: где на экране начинается и кончается строка, в которой стоит каретка. Поле -
 * один блок с переносами «\n» в тексте, а строка собирается из соседних узлов: текста, чипов и
 * опор каретки между ними.
 */

/** Чем чип выглядит в тексте строки: строка с одним чипом - не пустая. */
const CHIP_CHAR = '\ufffc'

/** Узел поля буквами: блок и <br> самого браузера начинают новую строку, как при чтении поля. */
const lineText = (node: Node, isChip: (node: Node) => boolean): string => {
  if (node instanceof Text) return node.data

  return isChip(node) ? CHIP_CHAR : `\n${node.textContent ?? ''}`
}

/** Что стоит в строке до каретки. */
const lineBefore = (range: Range, isChip: (node: Node) => boolean): string => {
  const { startContainer: container, startOffset: offset } = range
  const inText = container instanceof Text
  let text = inText ? container.data.slice(0, offset) : ''
  let node: Node | null | undefined = inText
    ? container.previousSibling
    : container.childNodes[offset - 1]

  for (; node && !text.includes('\n'); node = node.previousSibling) {
    text = lineText(node, isChip) + text
  }

  return withoutAnchors(text.slice(text.lastIndexOf('\n') + 1))
}

/** Что стоит в строке после каретки и место, где строка кончается. */
const lineAfter = (
  root: HTMLElement,
  range: Range,
  isChip: (node: Node) => boolean,
): { text: string; end: Range } => {
  const { startContainer: container, startOffset: offset } = range
  const inText = container instanceof Text
  const end = document.createRange()
  let from = inText ? offset : 0
  let node: Node | null | undefined = inText ? container : container.childNodes[offset]
  let text = ''

  for (; node; node = node.nextSibling) {
    const own = lineText(node, isChip).slice(from)
    const at = own.indexOf('\n')

    if (at >= 0) {
      if (node instanceof Text) end.setStart(node, from + at)
      else end.setStartBefore(node)

      end.collapse(true)

      return { text: withoutAnchors(text + own.slice(0, at)), end }
    }

    text += own
    from = 0
  }

  end.selectNodeContents(root)
  end.collapse(false)

  return { text: withoutAnchors(text), end }
}

/**
 * Узлы - отдельной строкой поля (цитата с плюсом или минусом, просьба владельца): каретка в начале
 * строки - прямо туда, а набранное после неё уходит строкой ниже; каретка дальше - новой строкой
 * под той, где она стоит, фраза не рвётся. Возвращает каретку сразу за вставленным, до переноса:
 * туда дописывают слова к знаку.
 */
export const insertOwnLine = (
  root: HTMLElement,
  caret: Range,
  nodes: readonly Node[],
  isChip: (node: Node) => boolean,
): Range => {
  const after = lineAfter(root, caret, isChip)
  const atStart = lineBefore(caret, isChip).trim() === ''
  const range = atStart ? caret.cloneRange() : after.end

  if (!atStart) insertAtRange(range, document.createTextNode('\n'))

  for (const node of nodes) insertAtRange(range, node)

  const end = caretInText(range).cloneRange()

  if (atStart && after.text.trim() !== '') insertAtRange(range, document.createTextNode('\n'))

  return end
}
