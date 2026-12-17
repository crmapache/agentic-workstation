import { create } from 'zustand'

/** Сколько шагов помнить на проект в каждую сторону. */
const UNDO_LIMIT = 100

/** Ключи журнала главного процесса (files:revert) по сторонам, последний - сверху. */
type History = { done: string[]; undone: string[] }

const EMPTY: History = { done: [], undone: [] }

type TreeUndoStore = {
  byProject: Record<string, History>
  /** Отмена или повтор идёт: следующий ⌘Z ждёт его, а не отменяет то же самое второй раз. */
  busy: boolean
  /** Новое действие: в историю отмены, а повторять после него уже нечего. */
  record: (projectId: string, token: string) => void
  /** Снять последний шаг стороны; пусто - undefined. */
  take: (projectId: string, side: keyof History) => string | undefined
  /** Положить шаг на сторону, не трогая другую: отменённое - в повтор, повторённое - в отмену. */
  put: (projectId: string, side: keyof History, token: string) => void
  setBusy: (busy: boolean) => void
}

const limited = (tokens: readonly string[]) => tokens.slice(-UNDO_LIMIT)

/**
 * История отмены действий дерева (⌘Z, ⇧⌘Z), своя у каждого проекта (ADR 0189). Окно держит
 * лишь ключи и порядок; что делать при отмене, знает журнал главного процесса. В памяти, как и
 * журнал: перезапуск IDE историю не переживает.
 */
export const useTreeUndoStore = create<TreeUndoStore>()((set, get) => ({
  byProject: {},
  busy: false,
  record: (projectId, token) =>
    set((state) => {
      const history = state.byProject[projectId] ?? EMPTY

      return {
        byProject: {
          ...state.byProject,
          [projectId]: { done: limited([...history.done, token]), undone: [] },
        },
      }
    }),
  take: (projectId, side) => {
    const history = get().byProject[projectId] ?? EMPTY
    const token = history[side].at(-1)

    if (token) {
      set((state) => ({
        byProject: {
          ...state.byProject,
          [projectId]: { ...history, [side]: history[side].slice(0, -1) },
        },
      }))
    }

    return token
  },
  put: (projectId, side, token) =>
    set((state) => {
      const history = state.byProject[projectId] ?? EMPTY

      return {
        byProject: {
          ...state.byProject,
          [projectId]: { ...history, [side]: limited([...history[side], token]) },
        },
      }
    }),
  setBusy: (busy) => set({ busy }),
}))
