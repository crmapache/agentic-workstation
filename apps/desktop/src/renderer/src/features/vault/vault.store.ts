import { create } from 'zustand'

import type { SecretScope } from '@shared/secrets'

import type { EntryPlace, VaultPanel } from './vault.types'

type VaultStore = {
  panel: VaultPanel | null
  openEntry: (projectPath: string, id: string) => void
  /** Новая запись; place - раздел и папка, из которой её начали. */
  openNew: (projectPath: string, place?: EntryPlace) => void
  /** Имя папки: новой в разделе (id null) или переименовать. */
  openFolder: (projectPath: string, scope: SecretScope, id: string | null) => void
  openDeleteFolder: (projectPath: string, id: string) => void
  close: () => void
}

/**
 * Какое окно открыто на виде Vault. Только какое: секретные значения сюда не попадают - открытое
 * «глазом» живёт в состоянии самого окна и пропадает вместе с ним.
 */
export const useVaultStore = create<VaultStore>()((set) => ({
  panel: null,
  openEntry: (projectPath, id) => set({ panel: { kind: 'entry', projectPath, id } }),
  openNew: (projectPath, place) =>
    set({ panel: { kind: 'new', projectPath, place: place ?? null } }),
  openFolder: (projectPath, scope, id) =>
    set({ panel: { kind: 'folder', projectPath, scope, id } }),
  openDeleteFolder: (projectPath, id) => set({ panel: { kind: 'deleteFolder', projectPath, id } }),
  close: () => set({ panel: null }),
}))
