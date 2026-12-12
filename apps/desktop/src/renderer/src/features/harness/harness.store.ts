import { create } from 'zustand'

import type { HarnessKind } from '@shared/harness'
import type { ProviderId } from '@shared/providers'

import type { HarnessGrouping } from './harness.types'

type HarnessStore = {
  provider: ProviderId
  query: string
  grouping: HarnessGrouping
  /** Показанные виды; пусто - все. */
  kinds: readonly HarnessKind[]
  /** Элемент, чьё окно подробностей открыто. */
  openId: string | null
  setProvider: (provider: ProviderId) => void
  setQuery: (query: string) => void
  setGrouping: (grouping: HarnessGrouping) => void
  toggleKind: (kind: HarnessKind) => void
  clearKinds: () => void
  open: (id: string) => void
  close: () => void
}

/**
 * Интерфейс вида Harness (ADR 0185): провайдер, поиск, раскладка, фильтр видов и открытая
 * карточка. Сами элементы - у главного процесса, в кэше запроса (harness.queries.ts).
 */
export const useHarnessStore = create<HarnessStore>()((set) => ({
  provider: 'claude',
  query: '',
  grouping: 'level',
  kinds: [],
  openId: null,
  setProvider: (provider) => set({ provider }),
  setQuery: (query) => set({ query }),
  setGrouping: (grouping) => set({ grouping }),
  toggleKind: (kind) =>
    set((state) => ({
      kinds: state.kinds.includes(kind)
        ? state.kinds.filter((one) => one !== kind)
        : [...state.kinds, kind],
    })),
  clearKinds: () => set({ kinds: [] }),
  open: (id) => set({ openId: id }),
  close: () => set({ openId: null }),
}))
