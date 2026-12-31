import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import type {
  TrackerUndo,
  TrackerDialog,
  TrackerEditor,
  TrackerReveal,
  TrackerClosing,
  TrackerFailure,
  TrackerSending,
} from './tracker.types'
import { keptFolds, keptSpread } from './tracker.utils'

type TrackerStore = {
  /** Открытая вкладка трекера у каждого проекта IDE - по пути проекта. */
  activeByPath: Record<string, string>
  /**
   * Что человек сам свернул в полоску или развернул из неё (ADR 0289) - по id колонки или дня:
   * переживает закрытие IDE. Нет записи - как решает доска: колонка раскрыта, день - по месту.
   */
  folded: Record<string, boolean>
  /** Карточки, у которых на плитке раскрыты все подзадачи (ADR 0296): помнится, как и свёрнутое. */
  spread: Record<string, true>
  editor: TrackerEditor | null
  sending: TrackerSending | null
  dialog: TrackerDialog | null
  /** Карточку закрывают, а подзадачи остались: вопрос человеку; answer - его ответ. */
  closing: TrackerClosing | null
  /** Последний отказ - в углу, пока его не закроют. Удачу видно на доске (ADR 0220). */
  failure: TrackerFailure | null
  undo: TrackerUndo
  /**
   * Место для уведомлений трекера поверх открытого окна карточки (CardNotices); null - окна нет, они в
   * углу. Окно по центру закрывает собой всё остальное, и «Undo» под ним не нажать.
   */
  noticeHost: HTMLElement | null
  /**
   * Карточка, на номер которой навели в полосе «Waits for» или метке «Unblocks» (ADR 0230): доска
   * подсвечивает её, чтобы было видно, где она. null - никакая.
   */
  pointed: string | null
  /** Карточка или группа, к которой доска встаёт и которую подсвечивает (ADR 0264); null - никакая. */
  reveal: TrackerReveal | null
  setActive: (projectPath: string, listId: string) => void
  fold: (groupId: string, folded: boolean) => void
  spreadCard: (cardId: string, isSpread: boolean) => void
  /**
   * Показать карточку: её вкладка, место на доске и её окно. Одна дорога для поиска и кнопки
   * уведомления - закрыл окно и видишь карточку там, где она стоит.
   */
  showCard: (projectPath: string, listId: string, cardId: string) => void
  /**
   * Показать карточку без её окна или группу (номер и адрес в чате, ADR 0313, 0317): вкладка, место на
   * доске и обводка до следующего нажатия.
   */
  pointOut: (projectPath: string, listId: string, id: string) => void
  /** Подсветить карточку на её новом месте: ей сменили день, и она уехала из-под руки. */
  light: (cardId: string) => void
  endReveal: () => void
  edit: (editor: TrackerEditor | null) => void
  /** Открыть окно отправки в очередь (null - закрыть); саму отправку делает useTrackerActions. */
  openSend: (sending: TrackerSending | null) => void
  open: (dialog: TrackerDialog | null) => void
  /** Спросить, закрыть ли карточку вместе с оставшимися подзадачами (ADR 0296). */
  askClose: (cardId: string) => Promise<boolean>
  fail: (code: TrackerFailure) => void
  dismiss: () => void
  offerUndo: (undo: TrackerUndo) => void
  hostNotices: (host: HTMLElement | null) => void
  point: (cardId: string | null) => void
}

const TRACKER_STORAGE_KEY = 'agentic-workstation.tracker.v1'

/**
 * Интерфейсное состояние трекера: какая вкладка открыта, что свёрнуто в полоски и у каких карточек
 * раскрыты подзадачи (помнится между запусками), что правится, что отправляется, последний отказ и «Undo» удаления. Доска -
 * в кэше React Query (state/tracker.queries.ts), не здесь.
 */
export const useTrackerStore = create<TrackerStore>()(
  persist(
    (set, get) => ({
      activeByPath: {},
      folded: {},
      spread: {},
      editor: null,
      sending: null,
      dialog: null,
      closing: null,
      failure: null,
      undo: null,
      noticeHost: null,
      pointed: null,
      reveal: null,
      setActive: (projectPath, listId) =>
        set((state) => ({
          activeByPath: { ...state.activeByPath, [projectPath]: listId },
        })),
      fold: (groupId, folded) =>
        set((state) => ({ folded: keptFolds({ ...state.folded, [groupId]: folded }, Date.now()) })),
      spreadCard: (cardId, isSpread) =>
        set((state) => ({ spread: keptSpread(state.spread, cardId, isSpread) })),
      showCard: (projectPath, listId, cardId) =>
        set((state) => ({
          activeByPath: { ...state.activeByPath, [projectPath]: listId },
          reveal: { id: cardId },
          editor: { kind: 'card', cardId },
        })),
      pointOut: (projectPath, listId, id) =>
        set((state) => ({
          activeByPath: { ...state.activeByPath, [projectPath]: listId },
          reveal: { id, held: true },
        })),
      light: (cardId) => set({ reveal: { id: cardId, still: true } }),
      endReveal: () => set({ reveal: null }),
      edit: (editor) => set({ editor }),
      openSend: (sending) => set({ sending }),
      open: (dialog) => set({ dialog }),
      askClose: (cardId) =>
        new Promise((resolve) => {
          // Новый вопрос поверх старого: прежний остаётся без «да».
          get().closing?.answer(false)
          set({
            closing: {
              cardId,
              answer: (closes) => {
                set({ closing: null })
                resolve(closes)
              },
            },
          })
        }),
      fail: (failure) => set({ failure }),
      dismiss: () => set({ failure: null }),
      offerUndo: (undo) => set({ undo }),
      hostNotices: (noticeHost) => set({ noticeHost }),
      point: (pointed) => set({ pointed }),
    }),
    {
      name: TRACKER_STORAGE_KEY,
      partialize: ({ activeByPath, folded, spread }) => ({ activeByPath, folded, spread }),
    },
  ),
)
