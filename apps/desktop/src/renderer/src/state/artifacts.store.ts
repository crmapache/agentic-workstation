import { create } from 'zustand'

import type { ArtifactAccess } from '@shared/artifacts'

/** Какие страницы на полке: все или по доступу. */
export type ArtifactFilter = 'all' | ArtifactAccess

type ArtifactsStore = {
  /** Открытая страница; null - полка. */
  openId: string | null
  /** Открыть сразу с комментариями: номер просьбы, чтобы вторая подряд тоже сработала. */
  commentsAsk: number
  filter: ArtifactFilter
  query: string
  open: (id: string, withComments?: boolean) => void
  close: () => void
  setFilter: (filter: ArtifactFilter) => void
  setQuery: (query: string) => void
}

/**
 * Что показано на виде Artifacts. В state, а не в фиче: страницу открывают и из чата, и из
 * уведомления, и из поиска везде.
 */
export const useArtifactsStore = create<ArtifactsStore>()((set) => ({
  openId: null,
  commentsAsk: 0,
  filter: 'all',
  query: '',
  open: (openId, withComments = false) =>
    set((state) => ({ openId, commentsAsk: withComments ? state.commentsAsk + 1 : 0 })),
  close: () => set({ openId: null, commentsAsk: 0 }),
  setFilter: (filter) => set({ filter }),
  setQuery: (query) => set({ query }),
}))
