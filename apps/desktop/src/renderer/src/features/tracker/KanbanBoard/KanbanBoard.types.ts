import type { TrackerList, TrackerGroup } from '@shared/tracker'

export type KanbanBoardProps = { list: TrackerList }

export type KanbanColumnProps = { column: TrackerGroup }

export type ColumnHeadProps = { column: TrackerGroup; onFold: () => void }

export type FoldedColumnProps = { column: TrackerGroup; onOpen: () => void }
