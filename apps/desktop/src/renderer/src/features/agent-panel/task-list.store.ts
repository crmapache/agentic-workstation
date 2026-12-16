import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { TASK_LIST_STORAGE_KEY } from './task-list.constants'

type TaskListStore = {
  /** Список развёрнут; по умолчанию - свёрнут до строки с текущей задачей. */
  isOpen: boolean
  toggle: () => void
}

/**
 * Развёрнут ли список задач модели над полем ввода - одно на все разговоры и переживает
 * перезапуск. Своё состояние у каждой отрисовки сбрасывалось на «развёрнут» при каждой смене
 * вкладки проекта, и человек сворачивал его заново (жалоба владельца). Свёрнутый показывает счёт
 * и текущую задачу, этого хватает, чтобы видеть, где модель.
 */
export const useTaskListStore = create<TaskListStore>()(
  persist(
    (set) => ({
      isOpen: false,
      toggle: () => set((state) => ({ isOpen: !state.isOpen })),
    }),
    {
      name: TASK_LIST_STORAGE_KEY,
      merge: (saved, current) => ({
        ...current,
        isOpen: (saved as { isOpen?: unknown } | null)?.isOpen === true,
      }),
    },
  ),
)
