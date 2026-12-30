/** Отступ внутрь от края карточки, где спрашиваем, что на экране: на самом краю - рамка и скругление. */
const EDGE_PX = 4

/**
 * Видна ли карточка на доске целиком: верх, низ и оба бока на экране, и сверху на них ничего не
 * лежит. Спрашивает страницу, что в этих точках, а не сравнивает рамки листаемых частей: так в счёт
 * идут и край колонки, и шапка, которая стоит поверх неё.
 */
export const isInSight = (card: Element): boolean => {
  const { left, right, top, bottom, width, height } = card.getBoundingClientRect()

  if (width === 0 || height === 0) return false

  const middleX = (left + right) / 2
  const middleY = (top + bottom) / 2

  return (
    [
      [middleX, top + EDGE_PX],
      [middleX, bottom - EDGE_PX],
      [left + EDGE_PX, middleY],
      [right - EDGE_PX, middleY],
    ] as const
  ).every(([x, y]) => card.contains(card.ownerDocument.elementFromPoint(x, y)))
}
