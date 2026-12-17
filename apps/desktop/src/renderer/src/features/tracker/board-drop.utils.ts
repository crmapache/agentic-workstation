import type { BoardNeighbours } from './tracker.utils'
import type { Rect, DropHit, DropMark, DropPlace, DragSource } from './Board/Board.types'

type Placed = { place: DropPlace; mark: DropMark }

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

// Линия места - посреди зазора до соседа: «после A» и «перед B» рисуются одной линией.
const above = (rect: Rect, gap: number): DropMark => ({
  axis: 'h',
  x: rect.left,
  y: rect.top - gap / 2,
  length: rect.width,
})
const below = (rect: Rect, gap: number): DropMark => ({
  axis: 'h',
  x: rect.left,
  y: rect.top + rect.height + gap / 2,
  length: rect.width,
})
/**
 * Место карточки под рукой: выше или ниже карточки в её группе, над колонкой мимо карточек - в
 * конец группы. Над самой собой места нет.
 */
const cardPlace = (
  hit: DropHit,
  y: number,
  source: DragSource,
  near: BoardNeighbours,
): Placed | null => {
  if (hit.kind === 'card') {
    if (hit.id === source.id) return null

    const before = y < hit.rect.top + hit.rect.height / 2

    return {
      place: {
        kind: 'card',
        groupId: hit.groupId,
        beforeId: before ? hit.id : (near.nextTask.get(hit.id) ?? null),
      },
      mark: before ? above(hit.rect, hit.gap) : below(hit.rect, hit.gap),
    }
  }

  if (hit.kind === 'group' && hit.end) {
    return {
      place: { kind: 'card', groupId: hit.id, beforeId: null },
      mark: above(hit.end, hit.gap),
    }
  }

  return null
}

/**
 * Место группы - по всему ряду, а не по колонке под рукой: перед первой колонкой, середина
 * шапки которой правее руки, иначе в конец потока. Линия - посреди зазора между колонками, во всю высоту ряда.
 */
const groupPlace = (hit: DropHit, x: number): Placed | null => {
  if (hit.kind !== 'row') return null

  const index = hit.columns.findIndex((column) => x < column.head.left + column.head.width / 2)
  const at = index < 0 ? hit.columns.length : index
  const next = hit.columns[at]
  const prev = hit.columns[at - 1]
  const line = next
    ? next.rect.left - hit.gap / 2
    : prev
      ? prev.rect.left + prev.rect.width + hit.gap / 2
      : (hit.end?.left ?? hit.box.left)

  return {
    place: { kind: 'group', flowId: hit.flowId, beforeId: next?.id ?? null },
    mark: { axis: 'v', x: line, y: hit.box.top, length: hit.box.height },
  }
}

/** Место потока: выше или ниже потока под рукой. */
const flowPlace = (hit: DropHit, y: number, near: BoardNeighbours): Placed | null => {
  if (hit.kind !== 'flow') return null

  const before = y < hit.rect.top + hit.rect.height / 2

  return {
    place: { kind: 'flow', beforeId: before ? hit.id : (near.nextFlow.get(hit.id) ?? null) },
    mark: before ? above(hit.rect, hit.gap) : below(hit.rect, hit.gap),
  }
}

/** Место под рукой для того, что несут; null - сюда нельзя. */
export const placeOf = (
  hit: DropHit,
  x: number,
  y: number,
  source: DragSource,
  near: BoardNeighbours,
): Placed | null =>
  source.kind === 'card'
    ? cardPlace(hit, y, source, near)
    : source.kind === 'group'
      ? groupPlace(hit, x)
      : flowPlace(hit, y, near)

/**
 * Линия места в пределах видимой страницы: колонка за краем ряда или ряд выше шапки вида не
 * выносят её на соседние панели окна. Поперёк линии она прижимается к краю, вдоль - режется.
 */
export const clipMark = (mark: DropMark, view: Rect): DropMark => {
  const right = view.left + view.width
  const bottom = view.top + view.height

  if (mark.axis === 'v') {
    const top = Math.max(mark.y, view.top)

    return {
      ...mark,
      x: clamp(mark.x, view.left, right),
      y: top,
      length: Math.max(0, Math.min(mark.y + mark.length, bottom) - top),
    }
  }

  const left = Math.max(mark.x, view.left)

  return {
    ...mark,
    x: left,
    y: clamp(mark.y, view.top, bottom),
    length: Math.max(0, Math.min(mark.x + mark.length, right) - left),
  }
}
