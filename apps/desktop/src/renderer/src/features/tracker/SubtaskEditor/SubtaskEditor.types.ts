import type {
  TrackerSubtask,
  TrackerSubtaskDraft,
  TrackerSubtaskFields,
} from '@shared/tracker-subtasks'

/**
 * Что редактор подзадач может сделать: у карточки на доске каждая правка уходит сразу, у новой -
 * копится до «Add». extract - сделать подзадачу карточкой; у новой карточки его нет.
 */
export type SubtaskActions = {
  add: (items: TrackerSubtaskDraft[]) => void
  update: (id: string, fields: Partial<TrackerSubtaskFields>) => void
  move: (id: string, beforeId: string | null) => void
  remove: (id: string) => void
  extract?: ((id: string) => void) | undefined
}

export type SubtaskEditorProps = {
  subtasks: readonly TrackerSubtask[]
  actions: SubtaskActions
  today: number
}

/** Куда встанет подзадача, которую несут: перед строкой или после неё. */
export type SubtaskDrop = { id: string; side: 'before' | 'after' }

export type SubtaskItemProps = {
  subtask: TrackerSubtask
  actions: SubtaskActions
  today: number
  drop: SubtaskDrop['side'] | null
  onGrab: () => void
  onOver: (side: SubtaskDrop['side']) => void
  onDrop: () => void
  onRelease: () => void
  /** Сдвиг на шаг клавиатурой (Alt+стрелки): -1 - выше, 1 - ниже. */
  onShift: (delta: -1 | 1) => void
}

export type SubtaskControlProps = {
  subtask: TrackerSubtask
  onChange: (fields: Partial<TrackerSubtaskFields>) => void
}

export type SubtaskDayProps = SubtaskControlProps & { today: number }

export type NewSubtaskProps = {
  isFirst: boolean
  isFull: boolean
  onAdd: (items: TrackerSubtaskDraft[]) => void
}
