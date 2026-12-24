/** Мерки примерки (ADR 0284, 0286): вылезло ли слово, не сжат ли текст в столбик, не легли ли подписи внахлёст. */
const range = document.createRange()

/** Настоящий край текста: рамка элемента бывает и шире, и уже своих слов. */
export const textBox = (node: Element): DOMRect => {
  range.selectNodeContents(node)

  return range.getBoundingClientRect()
}

export const linesIn = (node: Element) =>
  Math.round(textBox(node).height / Number.parseFloat(getComputedStyle(node).lineHeight))

/** Текст столбиком: строк много, а в каждой по слову. */
export const isSqueezed = (node: Element, letters: number): boolean => {
  const text = node.textContent?.trim() ?? ''
  if (text.length < letters) return false
  const lines = linesIn(node)

  return lines > 3 && text.length / lines < letters
}

export const isOver = (node: Element) => node.scrollWidth > node.clientWidth + 1

/** Доли пикселя решают: слово, которому не хватило трети, браузер потом перенёс бы. */
export const isWordOver = (node: Element) =>
  textBox(node).width > node.getBoundingClientRect().width + 0.1

export const isTextRoomy = (node: Element, letters = 13) =>
  !isWordOver(node) && !isSqueezed(node, letters)

type Edges = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

/** Легли ли две подписи внахлёст: между ними должен остаться просвет. */
export const isTouching = (a: Edges, b: Edges, gap = 4) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom - 2 && b.top < a.bottom - 2

/** Подвинуть подпись внутрь рамки: у крайней точки половина имени висела бы за краем. */
export const nudge = (node: HTMLElement, frame: Edges) => {
  node.style.setProperty('--dx', '0px')
  const { left, right } = node.getBoundingClientRect()
  const shift = Math.max(frame.left - left, 0) || Math.min(frame.right - right, 0)
  if (shift) node.style.setProperty('--dx', `${Math.round(shift)}px`)
}

export const show = (node: HTMLElement, isShown: boolean) => {
  node.style.visibility = isShown ? '' : 'hidden'
}
