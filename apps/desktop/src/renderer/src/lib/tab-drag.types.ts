import type { ReorderView } from './reorder-drag.types'

/** Ось ряда: вкладки стоят слева направо (x), иконки полосы окна - сверху вниз (y). */
export type DragAxis = 'x' | 'y'

/** Где вкладка стояла в начале жеста, вдоль оси ряда: начало (левый или верхний край) и размер. */
export type TabSlot = { id: string; start: number; size: number }

/** Картина жеста ряда: сдвиги - числом вдоль его оси. */
export type TabDragView = ReorderView<number>
