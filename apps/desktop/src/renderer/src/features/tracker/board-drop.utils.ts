import type { TrackerCard } from '@shared/tracker'
import { TIER, isHeld, tierOf } from '@shared/tracker-waits'

import type { BoardNeighbours } from './tracker.utils'
import type { Rect, DropHit, DropMark, DropPlace, DragSource } from './Board/Board.types'

/** Место и линия, которая его показывает; без линии - полоска, она подсвечивается сама. */
export type Placed = { place: DropPlace; mark: DropMark | null }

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
const beside = (rect: Rect, gap: number, before: boolean): DropMark => ({
  axis: 'v',
  x: before ? rect.left - gap / 2 : rect.left + rect.width + gap / 2,
  y: rect.top,
  length: rect.height,
})

/** Линия перед соседом: над ним, а в ряду - слева от него. */
export const markBefore = (rect: Rect, gap: number, sideways: boolean): DropMark =>
  sideways ? beside(rect, gap, true) : above(rect, gap)

/**
 * Место карточки под рукой: выше или ниже карточки в её группе (в ряду - левее или правее), над
 * колонкой мимо карточек - в конец видимого. Полоска принимает целиком, без линии. Над самой собой
 * места нет.
 */
const cardPlace = (
  hit: DropHit,
  x: number,
  y: number,
  source: DragSource,
  near: BoardNeighbours,
): Placed | null => {
  if (hit.kind === 'card') {
    if (hit.id === source.id) return null

    const before = hit.sideways
      ? x < hit.rect.left + hit.rect.width / 2
      : y < hit.rect.top + hit.rect.height / 2

    return {
      place: {
        kind: 'card',
        groupId: hit.groupId,
        beforeId: before ? hit.id : (near.nextTask.get(hit.id) ?? null),
      },
      mark: hit.sideways
        ? beside(hit.rect, hit.gap, before)
        : before
          ? above(hit.rect, hit.gap)
          : below(hit.rect, hit.gap),
    }
  }

  if (hit.kind === 'group' && hit.end) {
    return {
      place: { kind: 'card', groupId: hit.id, beforeId: hit.next },
      mark: above(hit.end, hit.gap),
    }
  }

  if (hit.kind === 'whole')
    return { place: { kind: 'card', groupId: hit.id, beforeId: hit.next }, mark: null }

  return null
}

/**
 * Место колонки - по всему ряду, а не по колонке под рукой: перед первой колонкой, середина
 * шапки которой правее руки, иначе в конец листа. Линия - посреди зазора между колонками, во всю высоту ряда.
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
    place: { kind: 'group', listId: hit.listId, beforeId: next?.id ?? null },
    mark: { axis: 'v', x: line, y: hit.box.top, length: hit.box.height },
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
  source.kind === 'card' ? cardPlace(hit, x, y, source, near) : groupPlace(hit, x)

/** Останется ли карточка сделанной, если её перенести: из колонки сделанного она выходит открытой. */
const staysDone = (card: TrackerCard, near: BoardNeighbours): boolean =>
  card.done && near.groups.get(near.groupOf.get(card.id) ?? '')?.done !== true

/**
 * Где карточка встанет на самом деле: группа стоит ярусами - доступные, заблокированные, сделанные (ADR
 * 0295, 0300), и рука двигает карточку только в своём. Брошена ниже него - встаёт последней в нём,
 * выше - первой; сделанная встаёт среди сделанных по времени, и в своей группе ей двигаться некуда. В
 * колонке сделанного порядок ставит рука.
 */
export const landingOf = (
  source: DragSource,
  place: DropPlace,
  near: BoardNeighbours,
): DropPlace => {
  if (place.kind !== 'card') return place

  const target = near.groups.get(place.groupId)
  const card = near.groups
    .get(near.groupOf.get(source.id) ?? '')
    ?.tasks.find((one) => one.id === source.id)

  if (!target || !card || target.done) return place

  if (staysDone(card, near)) {
    if (target.tasks.includes(card)) return { ...place, beforeId: card.id }

    const older = target.tasks.find((one) => one.done && (one.doneAt ?? 0) < (card.doneAt ?? 0))

    return { ...place, beforeId: older?.id ?? null }
  }

  const own = isHeld(card) ? TIER.held : TIER.free
  const before = target.tasks.find((one) => one.id === place.beforeId)
  const tier = before ? tierOf(before) : TIER.done

  if (tier === own) return place

  // Выше своего яруса - к его началу, ниже - к началу следующего, то есть под последнюю в своём.
  const next = target.tasks.find((one) => (tier < own ? tierOf(one) >= own : tierOf(one) > own))

  return { ...place, beforeId: next?.id ?? null }
}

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
