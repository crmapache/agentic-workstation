import { create } from 'zustand'

/**
 * Какой поток доски проекта открыт на телефоне - на проект: ушёл в карточку и вернулся, а поток
 * тот же. Живёт, пока открыта страница; без выбора открывается поток с сегодняшней колонкой.
 */
type TrackerPickState = {
  flows: Record<string, string>
  pick: (projectKey: string, flowId: string) => void
}

export const useTrackerPick = create<TrackerPickState>((set) => ({
  flows: {},
  pick: (projectKey, flowId) =>
    set((state) => ({ flows: { ...state.flows, [projectKey]: flowId } })),
}))
