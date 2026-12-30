import { create } from 'zustand'

type CanvasStore = {
  /** Холст, на котором человек сейчас выбирает элемент; null - не выбирает. */
  picking: string | null
  startPicking: (id: string) => void
  stopPicking: () => void
}

/** Выбор элемента холста (ADR 0315): кнопка - в шапке, рамка - внутри фрейма. */
export const useCanvasStore = create<CanvasStore>()((set) => ({
  picking: null,
  startPicking: (picking) => set({ picking }),
  stopPicking: () => set({ picking: null }),
}))
