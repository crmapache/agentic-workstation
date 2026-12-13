import { create } from 'zustand'

import type { UndoStep } from './file-tree.types'

/** Сколько шагов помнить на проект в каждую сторону. */
const UNDO_LIMIT = 100

type History = { done: UndoStep[]; undone: UndoStep[] }

const EMPTY: History = { done: [], undone: [] }

type TreeUndoStore = {
  byProject: Record<string, History>
  /** Отмена или повтор идёт: следующий ⌘Z ждёт его, а не отменяет то же самое второй раз. */
  busy: boolean
  /** Новое действие: в историю отмены, а повторять после него уже нечего. */
  record: (projectId: string, step: UndoStep) => void
  /** Снять последний шаг стороны; пусто - undefined. */
  take: (projectId: string, side: keyof History) => UndoStep | undefined
  /** Положить шаг на сторону, не трогая другую: отменённое - в повтор, повторённое - в отмену. */
  put: (projectId: string, side: keyof History, step: UndoStep) => void
  setBusy: (busy: boolean) => void
}

const limited = (steps: readonly UndoStep[]) => steps.slice(-UNDO_LIMIT)

/**
 * История отмены действий дерева (⌘Z, ⇧⌘Z), своя у каждого проекта (ADR 0189). Окно держит
 * лишь ключи и порядок; что делать при отмене, знает журнал главного процесса. В памяти, как и
 * журнал: перезапуск IDE историю не переживает.
 */
export const useTreeUndoStore = create<TreeUndoStore>()((set, get) => ({
  byProject: {},
  busy: false,
  record: (projectId, step) =>
    set((state) => {
      const history = state.byProject[projectId] ?? EMPTY

      return {
        byProject: {
          ...state.byProject,
          [projectId]: { done: limited([...history.done, step]), undone: [] },
        },
      }
    }),
  take: (projectId, side) => {
    const history = get().byProject[projectId] ?? EMPTY
    const step = history[side].at(-1)

    if (step) {
      set((state) => ({
        byProject: {
          ...state.byProject,
          [projectId]: { ...history, [side]: history[side].slice(0, -1) },
        },
      }))
    }

    return step
  },
  put: (projectId, side, step) =>
    set((state) => {
      const history = state.byProject[projectId] ?? EMPTY

      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...history, [side]: limited([...history[side], step]) },
        },
      }
    }),
  setBusy: (busy) => set({ busy }),
}))
