import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type {
  TrackerUndo,
  TrackerDialog,
  TrackerEditor,
  TrackerReveal,
  TrackerFailure,
  TrackerSending,
} from './tracker.types'
import { keptFolds } from './tracker.utils'

type TrackerStore = {
  /** Открытая вкладка трекера у каждого проекта IDE - по пути проекта. */
  activeByPath: Record<string, string>
  /**
   * Что человек сам свернул в полоску или развернул из неё (ADR 0289) - по id колонки или дня:
   * переживает закрытие IDE. Нет записи - как решает доска: колонка раскрыта, день - по месту.
   */
  folded: Record<string, boolean>
  editor: TrackerEditor | null
  sending: TrackerSending | null
  dialog: TrackerDialog | null
  /** Последний отказ - в углу, пока его не закроют. Удачу видно на доске (ADR 0220). */
  failure: TrackerFailure | null
  undo: TrackerUndo
  /**
   * Карточка, на номер которой навели в полосе «Waits for» или метке «Unblocks» (ADR 0230): доска
   * подсвечивает её, чтобы было видно, где она. null - никакая.
   */
  pointed: string | null
  /** Карточка, к которой доска встаёт и которую подсвечивает (ADR 0264); null - никакая. */
  reveal: TrackerReveal | null
  setActive: (projectPath: string, listId: string) => void
  fold: (groupId: string, folded: boolean) => void
  /**
   * Показать карточку: её вкладка, место на доске и её окно. Одна дорога для поиска и кнопки
   * уведомления - закрыл окно и видишь карточку там, где она стоит.
   */
  showCard: (projectPath: string, listId: string, cardId: string) => void
  /** Подсветить карточку на её новом месте: ей сменили день, и она уехала из-под руки. */
  light: (cardId: string) => void
  endReveal: () => void
  edit: (editor: TrackerEditor | null) => void
  /** Открыть окно отправки в очередь (null - закрыть); саму отправку делает useTrackerActions. */
  openSend: (sending: TrackerSending | null) => void
  open: (dialog: TrackerDialog | null) => void
  fail: (code: TrackerFailure) => void
  dismiss: () => void
  offerUndo: (undo: TrackerUndo) => void
  point: (cardId: string | null) => void
}

const TRACKER_STORAGE_KEY = 'agentic-workstation.tracker.v1'

/**
 * Интерфейсное состояние трекера: какая вкладка открыта и что свёрнуто в полоски (помнится
 * между запусками), что правится, что отправляется, последний отказ и «Undo» удаления. Доска -
 * в кэше React Query (state/tracker.queries.ts), не здесь.
 */
export const useTrackerStore = create<TrackerStore>()(
  persist(
    (set) => ({
      activeByPath: {},
      folded: {},
      editor: null,
      sending: null,
      dialog: null,
      failure: null,
      undo: null,
      pointed: null,
      reveal: null,
      setActive: (projectPath, listId) =>
        set((state) => ({
          activeByPath: { ...state.activeByPath, [projectPath]: listId },
        })),
      fold: (groupId, folded) =>
        set((state) => ({ folded: keptFolds({ ...state.folded, [groupId]: folded }, Date.now()) })),
      showCard: (projectPath, listId, cardId) =>
        set((state) => ({
          activeByPath: { ...state.activeByPath, [projectPath]: listId },
          reveal: { cardId },
          editor: { kind: 'card', cardId },
        })),
      light: (cardId) => set({ reveal: { cardId, still: true } }),
      endReveal: () => set({ reveal: null }),
      edit: (editor) => set({ editor }),
      openSend: (sending) => set({ sending }),
      open: (dialog) => set({ dialog }),
      fail: (failure) => set({ failure }),
      dismiss: () => set({ failure: null }),
      offerUndo: (undo) => set({ undo }),
      point: (pointed) => set({ pointed }),
    }),
    {
      name: TRACKER_STORAGE_KEY,
      partialize: ({ activeByPath, folded }) => ({ activeByPath, folded }),
    },
  ),
)
