import type { TrackerList, TrackerGroup } from '@shared/tracker'

export type KanbanBoardProps = { list: TrackerList }

export type KanbanColumnProps = { column: TrackerGroup }

export type ColumnHeadProps = { column: TrackerGroup; onFold: () => void }

export type FoldedColumnProps = { column: TrackerGroup; onOpen: () => void }

/**
 * Куда встать доске при открытии: к колонке с работой, в конец (всё сделано) или остаться в начале
 * (карточек нет).
 */
export type BoardStart = { kind: 'column'; id: string } | { kind: 'end' } | null
