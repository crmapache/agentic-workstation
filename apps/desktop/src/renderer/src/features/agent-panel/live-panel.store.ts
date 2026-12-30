import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { LIVE_PANEL_STORAGE_KEY } from './live-panel.constants'

type LivePanelStore = {
  /** Картинка раскрыта; по умолчанию - да: ради неё окошко и стоит. */
  isOpen: boolean
  toggle: () => void
}

/**
 * Раскрыта ли живая картинка над лентой - одно на все разговоры и переживает перезапуск, как список
 * задач (task-list.store): свернул раз - в следующем ходе она не разворачивается сама.
 */
export const useLivePanelStore = create<LivePanelStore>()(
  persist(
    (set) => ({
      isOpen: true,
      toggle: () => set((state) => ({ isOpen: !state.isOpen })),
    }),
    {
      name: LIVE_PANEL_STORAGE_KEY,
      merge: (saved, current) => ({
        ...current,
        isOpen: (saved as { isOpen?: unknown } | null)?.isOpen !== false,
      }),
    },
  ),
)
