import type { MouseEvent } from 'react'

import type { TrackerList } from '@shared/tracker'

/** Что несут: карточку или группу - колонку канбана либо день (день несут только в чат). */
export type DragSource = { kind: 'card' | 'group'; id: string }

/** Куда положат: место в списке своего вида (beforeId - перед ним, null - в конец). */
export type DropPlace =
  | { kind: 'card'; groupId: string; beforeId: string | null }
  | { kind: 'group'; listId: string; beforeId: string | null }

/**
 * Куда бросили: место на доске или поле чата ИИ (карточку и группу - чипом в поле, ADR 0127,
 * 0230; zone - id поля из chat-drop.store).
 */
export type BoardDrop = { kind: 'place'; place: DropPlace } | { kind: 'chat'; zone: string }

/** Линия места под рукой: горизонтальная (h) или вертикальная (v), в координатах окна. */
export type DropMark = { axis: 'h' | 'v'; x: number; y: number; length: number }

export type Rect = { left: number; top: number; width: number; height: number }

/** Колонка ряда для места группы: вся колонка и её шапка. */
export type RowColumn = { id: string; rect: Rect; head: Rect }

/**
 * То, над чем рука: карточка (sideways - они стоят в ряд, а не столбцом), колонка или день мимо
 * карточек, полоска, которая принимает целиком, ряд колонок канбана (для колонки). gap - зазор до
 * соседа в пикселях: линия места встаёт посреди него, а не на краю одного из соседей, - «после A» и
 * «перед B» тогда одна и та же линия. next у группы - первая карточка, спрятанная за «Show more»:
 * конец видимого - перед ней, а не в конце колонки, которого не видно.
 */
export type DropHit =
  | {
      kind: 'card'
      id: string
      groupId: string
      rect: Rect
      gap: number
      sideways?: boolean | undefined
    }
  | { kind: 'group'; id: string; end: Rect | null; gap: number; next: string | null }
  | { kind: 'whole'; id: string; next: string | null }
  | {
      kind: 'row'
      listId: string
      columns: RowColumn[]
      box: Rect
      end: Rect | null
      gap: number
    }

/**
 * Картина жеста: что несут, где рука, размер и захват призрака, место. chat - поле чата под
 * рукой: над ним места на доске нет.
 */
export type BoardDrag = {
  source: DragSource
  x: number
  y: number
  grab: { dx: number; dy: number; width: number; height: number }
  place: DropPlace | null
  mark: DropMark | null
  chat: string | null
  /** Полоска под рукой: примет карточку целиком и подсвечена вместо линии места. */
  over: string | null
}

export type BoardDragApi = {
  drag: BoardDrag | null
  /** Нажатие на то, что можно нести: после порога начинается жест. */
  press: (event: MouseEvent<HTMLElement>, source: DragSource) => void
}

export type BoardProps = { list: TrackerList }

export type DragLayerProps = { drag: BoardDrag; title: string }
