import { create } from 'zustand'

import { RUNS_PAGE } from './scenarios.constants'
import type { RunPage, ScenariosHub } from './scenarios.types'

/** Хаб, каким его открывают: на прогонах - ради них кнопку жмут чаще всего. */
export const HUB_AT_FIRST: ScenariosHub = {
  band: 'runs',
  over: { kind: 'none' },
  edit: null,
  description: '',
  newScope: 'project',
  drafting: null,
  draftError: '',
  shownRuns: RUNS_PAGE,
  outcome: null,
}

type ScenariosStore = {
  /** Хаб по пути проекта. */
  hubs: Record<string, ScenariosHub>
  updateHub: (projectPath: string, change: (hub: ScenariosHub) => Partial<ScenariosHub>) => void
  /** Что открыто на вкладке каждого прогона. */
  pages: Record<string, RunPage>
  setPage: (runId: string, page: RunPage) => void
  /** Где читали ленту прогона - строкой, а не пикселями: прогон идёт, пока открыт лог. */
  places: Record<string, string>
  setPlace: (runId: string, row: string | null) => void
}

/**
 * Интерфейсное состояние сценариев: хаб проекта (полоса, форма поверх, редактор, черновик
 * модели) и страница вкладки прогона. Данные главного процесса здесь не живут - они в кэше
 * React Query (scenarios.queries.ts).
 */
export const useScenariosStore = create<ScenariosStore>()((set) => ({
  hubs: {},
  updateHub: (projectPath, change) =>
    set((store) => {
      const hub = store.hubs[projectPath] ?? HUB_AT_FIRST

      return { hubs: { ...store.hubs, [projectPath]: { ...hub, ...change(hub) } } }
    }),
  pages: {},
  setPage: (runId, page) => set((store) => ({ pages: { ...store.pages, [runId]: page } })),
  places: {},
  setPlace: (runId, row) =>
    set((store) => {
      const { [runId]: _old, ...rest } = store.places

      return { places: row === null ? rest : { ...rest, [runId]: row } }
    }),
}))

/** Хаб проекта из стора - с умолчаниями, пока его не трогали. */
export const useScenariosHub = (projectPath: string): ScenariosHub =>
  useScenariosStore((store) => store.hubs[projectPath] ?? HUB_AT_FIRST)
