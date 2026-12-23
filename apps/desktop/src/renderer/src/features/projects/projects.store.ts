import { create } from 'zustand'

import type { ElsewhereProject } from '@shared/settings-sync'

type ProjectsStore = {
  isCloneOpen: boolean
  /** Проект с другого компьютера, который клонируют; null - адрес наберёт человек. */
  cloning: ElsewhereProject | null
  openClone: (project?: ElsewhereProject) => void
  closeClone: () => void
}

/**
 * Открыт ли диалог клонирования. Открывают его и меню проекта, и поиск везде, а
 * рисует ProjectSwitcher - поэтому состояние не внутри него.
 */
export const useProjectsStore = create<ProjectsStore>()((set) => ({
  isCloneOpen: false,
  cloning: null,
  openClone: (project) => set({ isCloneOpen: true, cloning: project ?? null }),
  closeClone: () => set({ isCloneOpen: false }),
}))
