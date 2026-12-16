import { create } from 'zustand'

import type { AuthorState, AuthorStore } from './AuthorModal.types'

const EMPTY: AuthorState = { description: '', scope: null }

/**
 * Форма нового сценария вне React: набранное описание и выбранная полка переживают закрытое
 * окно и соседний вид середины - человек вернётся и допишет. Сам черновик пишется в фоне
 * главным процессом (ADR 0213), здесь его нет.
 */
export const useAuthorStore = create<AuthorStore>((set) => ({
  ...EMPTY,
  update: (patch) => set(patch),
  reset: () => set(EMPTY),
}))
