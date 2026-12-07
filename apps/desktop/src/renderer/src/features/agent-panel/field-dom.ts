import type { DraftChip, DraftToken } from '@shared/message-draft'

import { isAnchor, withoutAnchors } from './field-anchors'

/**
 * DOM поля ввода: текст и чипы одной лентой символов (как в ACC, composerDom). Это не
 * работа React: contentEditable правит браузер на каждую букву, а чипы - живые узлы,
 * за которыми стоят байты картинок. React их не видит; здесь всё, что читает поле,
 * пересобирает его и двигает каретку.
 */

/** Чей узел - по нему поле читает вложение обратно; не чип - undefined. */
export type ChipOf = (node: Node) => DraftChip | undefined

/** Новый узел чипа для поля. */
export type MakeChip = (chip: DraftChip) => HTMLElement

/**
 * Узел - в место свёрнутой каретки, без пустого текстового узла, который оставляет
 * Range.insertNode на краю текста: рядом с ним Chromium теряет набор иероглифа после
 * первой буквы («w我草» в ACC). Край не режется: в конце узла вставка встаёт после него,
 * в начале - перед, пустой узел заменяется; режется только середина.
 */
export const insertAtRange = (range: Range, node: Node): void => {
  const { startContainer: container, startOffset: offset } = range
  const parent = container.parentNode

  if (container instanceof Text && parent) {
    if (container.length === 0) parent.replaceChild(node, container)
    else if (offset >= container.length) parent.insertBefore(node, container.nextSibling)
    else if (offset === 0) parent.insertBefore(node, container)
    else range.insertNode(node)
  } else {
    range.insertNode(node)
  }

  range.setStartAfter(node)
  range.collapse(true)
}

/** Пустые текстовые узлы, оставленные удалением выделения перед вставкой, - прочь. */
export const dropEmptyText = (root: HTMLElement): void => {
  for (const node of Array.from(root.childNodes)) {
    if (node instanceof Text && node.length === 0) node.remove()
  }
}

const endRange = (root: HTMLElement): Range => {
  const range = document.createRange()

  range.selectNodeContents(root)
  range.collapse(false)

  return range
}

const endsWithBreak = (node: ChildNode | null): boolean =>
  node?.nodeType === Node.TEXT_NODE && (node.textContent ?? '').endsWith('\n')

/**
 * Пустой последней строке нужен запасной перенос: браузер её не рисует, и каретке негде
 * стоять - следующая буква встала бы перед переносом. Возвращает место перед запасным
 * переносом или null, если поле не кончается переносом.
 */
export const padTrailingBreak = (root: HTMLElement): Range | null => {
  const last = root.lastChild

  if (!last || last.nodeType !== Node.TEXT_NODE) return null

  const value = last.textContent ?? ''

  if (!value.endsWith('\n')) return null

  const padded = value.endsWith('\n\n') || (value === '\n' && endsWithBreak(last.previousSibling))

  if (!padded) last.textContent = `${value}\n`

  const range = document.createRange()

  range.setStart(last, padded ? value.length - 1 : value.length)
  range.collapse(true)

  return range
}

const select = (range: Range) => {
  const selection = window.getSelection()

  selection?.removeAllRanges()
  selection?.addRange(range)
}

/** Конец набранного - перед запасным переносом, если поле кончается переносом. */
export const fieldEnd = (root: HTMLElement): Range => padTrailingBreak(root) ?? endRange(root)

export const placeCaretAtEnd = (root: HTMLElement): void => select(fieldEnd(root))

/** Каретка рядом с чипом - с той стороны, куда шла стрелка. */
export const placeCaretBeside = (node: Node, side: 'before' | 'after'): void => {
  const range = document.createRange()

  if (side === 'before') range.setStartBefore(node)
  else range.setStartAfter(node)

  range.collapse(true)
  select(range)
}

/**
 * Каретка перед куском с этим номером - на месте вырезанного или подставленного. Номер - куска,
 * а не ребёнка: опору каретки перед чипом (field-anchors) правка ставит после пересборки, и
 * детей становится больше, чем кусков.
 */
export const placeCaretBefore = (root: HTMLElement, index: number): void => {
  const node = Array.from(root.childNodes).filter((child) => !isAnchor(child))[index]

  if (node) placeCaretBeside(node, 'before')
  else placeCaretAtEnd(root)
}

/** Оставленная каретка, если её узел ещё в поле; выделение - свёрнутое к концу. */
const keptCaret = (root: HTMLElement, kept: Range | null): Range | null => {
  if (!kept?.startContainer.isConnected || !root.contains(kept.startContainer)) return null

  const caret = kept.cloneRange()

  caret.collapse(false)

  return caret
}

/**
 * Каретка в поле. Выделение ушло из поля (выделяли текст в ленте, жали кнопку) - место, где
 * каретку оставили (kept), свёрнутое к концу: прежнее выделение вставка не стирает. Не
 * оставляли - конец набранного (перед запасным переносом).
 */
export const currentRange = (root: HTMLElement, kept: Range | null = null): Range => {
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null

  if (range && root.contains(range.startContainer)) return range

  return keptCaret(root, kept) ?? fieldEnd(root)
}

/** Перед местом ни буквы, ни чипа, ни переноса - самое начало поля. */
const atFieldStart = (root: HTMLElement, range: Range): boolean => {
  const head = document.createRange()

  head.setStart(root, 0)
  head.setEnd(range.startContainer, range.startOffset)

  const before = head.cloneContents()

  return before.textContent === '' && before.querySelector('*') === null
}

/**
 * Фокус пришёл без каретки - она туда, где её оставили (kept), иначе в конец набранного.
 * Chromium даёт полю такой фокус, когда его зовут focus() при выделении где-то ещё, переходят
 * в него Tab или закрытое окно (настройки) возвращает фокус: каретка остаётся снаружи или
 * встаёт в самое начало поля - и раньше, чем поле узнаёт о фокусе. Первая буква или вставка
 * уходили в начало черновика. Каретку в начале при оставленной в другом месте ставит только он:
 * нажатие мышью ставит свою позже, а код поля - туда, где её оставили.
 */
export const restoreCaret = (root: HTMLElement, kept: Range | null): void => {
  const selection = window.getSelection()
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null

  if (!range || !root.contains(range.startContainer)) return select(currentRange(root, kept))

  const caret = keptCaret(root, kept)

  if (range.collapsed && caret && atFieldStart(root, range) && !atFieldStart(root, caret)) {
    select(caret)
  }
}

/** Клавиатура полю извне (смена вкладки, приветствие, ⌘Esc): каретка - как у restoreCaret. */
export const takeKeyboard = (root: HTMLElement, kept: Range | null): void => {
  restoreCaret(root, kept)
  root.focus()
}

/**
 * Ближайший видимый символ соседних текстовых узлов в сторону side (опоры и пустой текст -
 * насквозь); вложение (чип, <br>) или край поля - пусто.
 */
const nearestChar = (node: Node | null | undefined, side: 'before' | 'after'): string => {
  for (let current = node; current;) {
    if (current.nodeType !== Node.TEXT_NODE) return ''

    const text = withoutAnchors(current.textContent ?? '')

    if (text) return side === 'before' ? text.slice(-1) : text.charAt(0)

    current = side === 'before' ? current.previousSibling : current.nextSibling
  }

  return ''
}

/**
 * Символ перед свёрнутым диапазоном; вложение или начало поля - пусто. Смотрит и через край
 * узла, как в ACC: текст поля лежит в нескольких узлах, и на краю своего узла чип в начале строки
 * вставал вплотную к слову перед ним. Опора каретки (field-anchors) - не символ: за ней - перенос.
 */
export const charBefore = (range: Range): string => {
  const { startContainer: container, startOffset: offset } = range

  if (container.nodeType !== Node.TEXT_NODE) {
    return nearestChar(container.childNodes[offset - 1], 'before')
  }

  const own = withoutAnchors((container.textContent ?? '').slice(0, offset))

  return own ? own.slice(-1) : nearestChar(container.previousSibling, 'before')
}

/**
 * Символ после - так же, через край узла: иначе место сразу за вставленным чипом казалось пустым,
 * и чип посреди фразы приносил второй пробел к уже стоящему.
 */
export const charAfter = (range: Range): string => {
  const { startContainer: container, startOffset: offset } = range

  if (container.nodeType !== Node.TEXT_NODE)
    return nearestChar(container.childNodes[offset], 'after')

  const own = withoutAnchors((container.textContent ?? '').slice(offset))

  return own ? own.charAt(0) : nearestChar(container.nextSibling, 'after')
}

/** Кончается ли строка с места from в тексте: перенос, <br> браузера или конец поля. */
const lineEndsAfter = (text: Text, from: number): boolean => {
  const rest = withoutAnchors(text.data.slice(from))

  if (rest) return rest.startsWith('\n')

  const next = text.nextSibling

  if (!next) return true

  return next instanceof Text ? lineEndsAfter(next, 0) : next.nodeName === 'BR'
}

/**
 * Каретка после вставки - внутрь текста, а не между детьми поля. Место между детьми сразу за
 * пробелом в конце строки Chromium при наборе переносит сам: буква вставала перед пробелом, а у
 * чипа в начале строки - и перед чипом. Перед местом текст - в его конец; за чипом уже стоит
 * пробел - за этот пробел, если дальше конец строки, а перед словом - вплотную за чип.
 */
export const caretInText = (range: Range): Range => {
  const { startContainer: container, startOffset: offset } = range

  if (!range.collapsed || container.nodeType === Node.TEXT_NODE) return range

  const before = container.childNodes[offset - 1]
  const after = container.childNodes[offset]
  const caret = document.createRange()

  if (before instanceof Text && withoutAnchors(before.data)) {
    caret.setStart(before, before.length)
  } else if (after instanceof Text && withoutAnchors(after.data)) {
    caret.setStart(after, /^[^\S\r\n]/.test(after.data) && lineEndsAfter(after, 1) ? 1 : 0)
  } else {
    return range
  }

  caret.collapse(true)

  return caret
}

/** Перед вложением пробел нужен, только если там не пробел и не начало поля. */
export const needsLeadingSpace = (char: string): boolean => char.length > 0 && !/\s/.test(char)

/**
 * После вложения пробел нужен всегда, как в ACC, - каретке надо где-то стоять, - но не второй.
 * Перевод строки за ним - не место для каретки: чип в конце строки перед следующей (или на новой
 * строке после Shift+Enter) оставался без пробела, и следующая буква липла к нему.
 */
export const needsTrailingSpace = (char: string): boolean => !/[^\S\r\n]/.test(char)

/**
 * Элемент поля, который не чип (блок или <br> самого браузера), - перенос строки и его
 * текст. Пустой - только перенос: Chromium ставит <br> вместо запасного переноса, и
 * пропущенный, он съедал строку человека. Ничего ещё не прочитано - пусто: пустое поле
 * в Chromium - одинокий <br>.
 */
export const blockText = (text: string, hasEarlier: boolean): string | null =>
  hasEarlier ? `\n${text}` : text || null

/** Запасной перенос под кареткой - разметка поля, а не сообщение. */
const withoutCaretLine = (tokens: DraftToken[]): DraftToken[] => {
  const last = tokens.at(-1)

  if (last?.kind !== 'text' || !last.value.endsWith('\n')) return tokens

  const value = last.value.slice(0, -1)

  return value ? [...tokens.slice(0, -1), { kind: 'text', value }] : tokens.slice(0, -1)
}

/** Поле обратно в куски - после каждой буквы и каждой правки. */
export const extractTokens = (root: HTMLElement, chipOf: ChipOf): DraftToken[] => {
  const tokens: DraftToken[] = []

  for (const node of Array.from(root.childNodes)) {
    const chip = chipOf(node)

    if (chip) {
      tokens.push({ kind: 'chip', chip })
      continue
    }

    // Опора каретки - разметка поля, не текст человека.
    const value =
      node.nodeType === Node.TEXT_NODE
        ? withoutAnchors(node.textContent ?? '') || null
        : node instanceof HTMLElement
          ? blockText(node.textContent ?? '', tokens.length > 0)
          : null

    if (value !== null) tokens.push({ kind: 'text', value })
  }

  return withoutCaretLine(tokens)
}

/**
 * Можно ли ставить каретку в поле после пересборки: каретка в contentEditable уносит
 * фокус, а у поля имени, ответа на вопрос или выделенного в ленте его отнимать нельзя.
 */
const mayTakeCaret = (root: HTMLElement): boolean => {
  const focused = document.activeElement
  const selection = window.getSelection()
  const selectedOutside =
    selection !== null &&
    selection.rangeCount > 0 &&
    !selection.isCollapsed &&
    !root.contains(selection.anchorNode)

  if (focused && root.contains(focused)) return true

  return (
    !selectedOutside &&
    !(focused instanceof HTMLInputElement) &&
    !(focused instanceof HTMLTextAreaElement)
  )
}

/**
 * Пересобрать поле из кусков - только для правок кода (вкладка, отмена, подстановка), не
 * для набора. Запасной перенос ставится здесь фактом: сообщение его не несёт.
 */
export const rebuildDom = (
  root: HTMLElement,
  tokens: readonly DraftToken[],
  makeChip: MakeChip,
) => {
  root.replaceChildren(
    ...tokens.map((token) =>
      token.kind === 'text' ? document.createTextNode(token.value) : makeChip(token.chip),
    ),
  )

  const last = root.lastChild

  if (last?.nodeType === Node.TEXT_NODE && (last.textContent ?? '').endsWith('\n')) {
    last.textContent = `${last.textContent ?? ''}\n`
  }

  if (mayTakeCaret(root)) placeCaretAtEnd(root)
}
