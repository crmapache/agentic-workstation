import { create } from 'zustand'

type VaultRevealStore = {
  /** Запись, которую попросили открыть: проект, где её показать, и id; null - не просили. */
  wanted: { projectPath: string; id: string } | null
  reveal: (projectPath: string, id: string) => void
  taken: () => void
}

/**
 * Какую запись хранилища открыть на виде Vault (ADR 0260). В state, а не в фиче хранилища: открывает
 * её и кнопка уведомления «впиши значения», а фичи друг друга не видят. Здесь только id - значений
 * записи этот стор не видит.
 */
export const useVaultRevealStore = create<VaultRevealStore>()((set) => ({
  wanted: null,
  reveal: (projectPath, id) => set({ wanted: { projectPath, id } }),
  taken: () => set({ wanted: null }),
}))
