import { create } from 'zustand'
import { persist } from 'zustand/middleware'

type LiveWindowStore = {
  /** Картинка раскрыта; по умолчанию - да. */
  isOpen: boolean
  toggle: () => void
  /** Разговор, чей экран компьютера сейчас стоит в окошке: полоса ComputerBar его не повторяет. */
  screenOf: string | null
  setScreenOf: (conversationId: string | null) => void
}

/**
 * Раскрыто ли живое окошко в разговоре - одно на все и помнится: свернул, чтобы не тратить мобильную
 * сеть, - само не развернётся.
 */
export const useLiveWindowStore = create<LiveWindowStore>()(
  persist(
    (set) => ({
      isOpen: true,
      toggle: () => set((state) => ({ isOpen: !state.isOpen })),
      screenOf: null,
      setScreenOf: (screenOf) => set({ screenOf }),
    }),
    {
      name: 'aw-live-window',
      partialize: ({ isOpen }) => ({ isOpen }),
      merge: (saved, current) => ({
        ...current,
        isOpen: (saved as { isOpen?: unknown } | null)?.isOpen !== false,
      }),
    },
  ),
)
