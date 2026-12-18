import { create } from 'zustand'

/**
 * Фильтр списка задач по проекту IDE - на машину: вкладку переключили туда и обратно, а фильтр
 * тот же. Живёт, пока открыта страница: это выбор на сейчас, а не настройка.
 */
type TasksFilterState = {
  byMachine: Record<string, string | null>
  pick: (agentId: string, projectKey: string | null) => void
}

export const useTasksFilter = create<TasksFilterState>((set) => ({
  byMachine: {},
  pick: (agentId, projectKey) =>
    set((state) => ({ byMachine: { ...state.byMachine, [agentId]: projectKey } })),
}))
