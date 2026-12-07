import { create } from 'zustand'

import type { VaultPanel } from './vault.types'

type VaultStore = {
  panel: VaultPanel | null
  openEntry: (projectPath: string, id: string) => void
  openNew: (projectPath: string) => void
  close: () => void
}

/**
 * Какое окно открыто на виде Vault. Только какое: секретные значения сюда не попадают - открытое
 * «глазом» живёт в состоянии самого окна и пропадает вместе с ним.
 */
export const useVaultStore = create<VaultStore>()((set) => ({
  panel: null,
  openEntry: (projectPath, id) => set({ panel: { kind: 'entry', projectPath, id } }),
  openNew: (projectPath) => set({ panel: { kind: 'new', projectPath } }),
  close: () => set({ panel: null }),
}))
