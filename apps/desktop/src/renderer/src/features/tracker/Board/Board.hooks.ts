import type { RefObject, MouseEvent as ReactMouseEvent } from 'react'
import { useRef, useState, useEffect, useCallback } from 'react'

import type { Placed } from '../board-drop.utils'
import { placeOf, clipMark, landingOf, markBefore } from '../board-drop.utils'
import type { BoardNeighbours } from '../tracker.utils'
import { swallowEndingClick } from '../../../lib/drag-gesture'
import {
  DRAG_THRESHOLD_PX,
  AUTO_SCROLL_EDGE_PX,
  AUTO_SCROLL_MAX_STEP_PX,
} from '../../../lib/drag-gesture.constants'
import { autoScrollStep } from '../../../lib/drag-gesture.utils'
import { chatDropAt, useChatDropStore } from '../../../state/chat-drop.store'
import type {
  Rect,
  DropHit,
  DropMark,
  BoardDrag,
  BoardDrop,
  DropPlace,
  DragSource,
  BoardDragApi,
} from './Board.types'
import { isSamePlace } from './Board.utils'

const rectOf = (node: Element): Rect => {
  const { left, top, width, height } = node.getBoundingClientRect()

  return { left, top, width, height }
}

/** Зазор раскладки узла (флекс или сетка) в пикселях: между колонками (column) или рядами (row). */
const gapOf = (node: Element | null, axis: 'column' | 'row'): number => {
  if (!node) return 0

  const style = getComputedStyle(node)

  return Number.parseFloat(axis === 'column' ? style.columnGap : style.rowGap) || 0
}

/**
 * Ряд колонок канбана под рукой целиком, по порядку с шапками: место колонки считается по всему
 * ряду, а не только по колонке, над которой рука (в зазоре между колонками она ни над одной).
 */
const rowAt = (under: Element): DropHit | null => {
  const row = under.closest<HTMLElement>('[data-columns]')

  if (!row?.dataset.columns) return null

  const end = row.querySelector('[data-row-end]')
  const columns = [
    ...row.querySelectorAll<HTMLElement>('[data-group-column], [data-group-whole]'),
  ].map((column) => ({
    id: column.dataset.groupColumn ?? column.dataset.groupWhole ?? '',
    rect: rectOf(column),
    head: rectOf(column.querySelector('header') ?? column),
  }))

  return {
    kind: 'row',
    listId: row.dataset.columns,
    columns,
    box: rectOf(row),
    end: end ? rectOf(end) : null,
    gap: gapOf(row, 'column'),
  }
}

/** Как стоят задачи группы: столбцом или в ряд, и зазор между ними - зазор её тела. */
const layoutOf = (column: Element | null) => {
  const body = column?.querySelector<HTMLElement>('[data-group-body]') ?? null
  const sideways = body?.dataset.sideways !== undefined

  return { sideways, gap: gapOf(body, sideways ? 'column' : 'row') }
}

/** Что под рукой: ближайший размеченный узел доски (data-атрибуты карточек, колонок, полосок). */
const hitAt = (x: number, y: number, kind: DragSource['kind']): DropHit | null => {
  const under = document.elementFromPoint(x, y)

  if (!under) return null
  if (kind === 'group') return rowAt(under)

  const whole = under.closest<HTMLElement>('[data-group-whole]')

  if (whole?.dataset.groupWhole)
    return { kind: 'whole', id: whole.dataset.groupWhole, next: whole.dataset.next ?? null }

  const card = under.closest<HTMLElement>('[data-card]')
  const column = under.closest<HTMLElement>('[data-group-column]')
  const { sideways, gap } = layoutOf(column)

  if (card?.dataset.card && card.dataset.group !== undefined)
    return {
      kind: 'card',
      id: card.dataset.card,
      groupId: card.dataset.group,
      rect: rectOf(card),
      gap,
      sideways,
    }

  if (column?.dataset.groupColumn) {
    const end = column.querySelector<HTMLElement>('[data-group-end]')

    return {
      kind: 'group',
      id: column.dataset.groupColumn,
      end: end ? rectOf(end) : null,
      gap,
      next: end?.dataset.next ?? null,
    }
  }

  return null
}

/**
 * Линия там, где карточка встанет, когда это не место под рукой (ярусы группы, ADR 0295, 0300): перед
 * карточкой, выше которой она ляжет, а нет её или она спрятана за «Show more» - перед низом группы.
 */
const landingMark = (root: Element, place: DropPlace): DropMark | null => {
  if (place.kind !== 'card') return null

  const column = root.querySelector(`[data-group-column="${CSS.escape(place.groupId)}"]`)
  const card = place.beforeId && `[data-card="${CSS.escape(place.beforeId)}"]`
  const next =
    (card && column?.querySelector(card)) || column?.querySelector('[data-group-end]') || null
  const { sideways, gap } = layoutOf(column)

  return next && markBefore(rectOf(next), gap, sideways)
}

/**
 * Место под рукой и линия там, где несомое ляжет. null - сюда нельзя или оно и так тут стоит: бросок
 * ничего не изменит. Полоске, которая берёт карточку целиком, линия не нужна.
 */
const dropAt = (
  hit: DropHit,
  x: number,
  y: number,
  source: DragSource,
  near: BoardNeighbours,
  board: Element,
): Placed | null => {
  const found = placeOf(hit, x, y, source, near)

  if (!found) return null

  const place = landingOf(source, found.place, near)

  if (isSamePlace(source, place, near)) return null

  const mark = found.mark && place !== found.place ? landingMark(board, place) : found.mark

  return { place, mark: mark && clipMark(mark, rectOf(board)) }
}

const stepAlong = (at: number, from: number, to: number, scrolled: number, room: number) =>
  autoScrollStep(
    at,
    { left: from, right: to },
    { before: scrolled, after: room - scrolled },
    AUTO_SCROLL_EDGE_PX,
    AUTO_SCROLL_MAX_STEP_PX,
  )

/**
 * Всё листаемое под рукой едет за ней у своего края: колонка и страница недель - сверху вниз, ряд
 * колонок - вбок. Листаемые части доски помечены data-board-scroll.
 */
const autoScroll = (x: number, y: number) => {
  let node = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-board-scroll]') ?? null

  while (node) {
    const box = node.getBoundingClientRect()

    node.scrollLeft += stepAlong(
      x,
      box.left,
      box.right,
      node.scrollLeft,
      node.scrollWidth - node.clientWidth,
    )
    node.scrollTop += stepAlong(
      y,
      box.top,
      box.bottom,
      node.scrollTop,
      node.scrollHeight - node.clientHeight,
    )
    node = node.parentElement?.closest<HTMLElement>('[data-board-scroll]') ?? null
  }
}

/**
 * Перетаскивание по доске: карточки между колонками и днями, колонки канбана. Порог 4 пикселя, под
 * рукой - призрак того, что несут, место показывает линия, а полоска, которая принимает целиком, -
 * подсветкой. У края колонки, ряда и страницы - прокрутка сама. Esc - отмена; своё же место не
 * предлагается вовсе. Карточку, колонку и день (за шапку) можно вынести с доски в поле чата ИИ -
 * оно подсвечивается и примет их чипом (ADR 0127, 0230).
 */
export const useBoardDrag = (
  neighbours: BoardNeighbours,
  root: RefObject<HTMLElement | null>,
  onDrop: (source: DragSource, drop: BoardDrop) => void,
): BoardDragApi => {
  const [drag, setDrag] = useState<BoardDrag | null>(null)
  const latest = useRef({ neighbours, onDrop })
  const frame = useRef<number | null>(null)

  useEffect(() => {
    latest.current = { neighbours, onDrop }
  })

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    },
    [],
  )

  const press = useCallback(
    (event: ReactMouseEvent<HTMLElement>, source: DragSource) => {
      if (event.button !== 0) return

      const startX = event.clientX
      const startY = event.clientY
      const box = event.currentTarget.getBoundingClientRect()
      const grab = {
        dx: startX - box.left,
        dy: startY - box.top,
        width: box.width,
        height: box.height,
      }
      let current: BoardDrag | null = null
      let pointer = { x: startX, y: startY }

      const update = () => {
        if (!current) return

        const { neighbours } = latest.current
        const chat = chatDropAt(pointer.x, pointer.y)
        const hit = chat ? null : hitAt(pointer.x, pointer.y, source.kind)
        const placed =
          hit && root.current
            ? dropAt(hit, pointer.x, pointer.y, source, neighbours, root.current)
            : null

        useChatDropStore.getState().setOver(chat)
        current = {
          ...current,
          x: pointer.x,
          y: pointer.y,
          place: placed?.place ?? null,
          mark: placed?.mark ?? null,
          chat,
          over: placed && hit?.kind === 'whole' ? hit.id : null,
        }
        setDrag(current)
      }
      const tick = () => {
        // Над полем чата доска не листается: рука ушла с неё бросать, а не искать место.
        if (!current?.chat) autoScroll(pointer.x, pointer.y)
        update()
        frame.current = requestAnimationFrame(tick)
      }
      const finish = (drop: boolean) => {
        window.removeEventListener('mousemove', handleMove)
        window.removeEventListener('mouseup', handleUp)
        window.removeEventListener('keydown', handleKey, true)

        if (frame.current !== null) cancelAnimationFrame(frame.current)
        frame.current = null

        if (!current) return

        swallowEndingClick()
        useChatDropStore.getState().setOver(null)

        const { place, chat } = current

        if (drop && chat) latest.current.onDrop(source, { kind: 'chat', zone: chat })
        else if (drop && place) latest.current.onDrop(source, { kind: 'place', place })

        current = null
        setDrag(null)
      }
      const handleMove = (move: MouseEvent) => {
        pointer = { x: move.clientX, y: move.clientY }

        if (!current) {
          if (Math.hypot(pointer.x - startX, pointer.y - startY) < DRAG_THRESHOLD_PX) return

          current = {
            source,
            x: pointer.x,
            y: pointer.y,
            grab,
            place: null,
            mark: null,
            chat: null,
            over: null,
          }
          frame.current = requestAnimationFrame(tick)
        }

        update()
      }
      const handleUp = () => finish(true)
      const handleKey = (key: KeyboardEvent) => {
        if (key.key !== 'Escape' || !current) return

        key.preventDefault()
        key.stopPropagation()
        finish(false)
      }

      window.addEventListener('mousemove', handleMove)
      window.addEventListener('mouseup', handleUp)
      window.addEventListener('keydown', handleKey, true)
    },
    [root],
  )

  return { drag, press }
}
