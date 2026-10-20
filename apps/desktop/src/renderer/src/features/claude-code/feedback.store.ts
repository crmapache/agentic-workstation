import { create } from 'zustand'

import type { FeedbackDraft, FeedbackResult } from './feedback.types'

type FeedbackStore = {
  draft: FeedbackDraft
  editDraft: (patch: Partial<FeedbackDraft>) => void
  /**
   * Ушло: черновик уходит, почта остаётся - кто написал раз, пишет и второй, а
   * переспросить почту значило бы, будто первое не засчиталось.
   */
  clearSent: (result: FeedbackResult) => void
}

const EMPTY_DRAFT: FeedbackDraft = {
  kind: 'bug',
  text: '',
  email: null,
  logs: true,
  sending: false,
  result: null,
}

/**
 * Черновик отзыва автору (экраны Feedback и «что уйдёт»). Интерфейсное состояние окна;
 * вложения и запомненная почта - у главного процесса.
 */
export const useFeedbackStore = create<FeedbackStore>()((set) => ({
  draft: EMPTY_DRAFT,
  editDraft: (patch) => set((state) => ({ draft: { ...state.draft, ...patch } })),
  clearSent: (result) =>
    set((state) => ({ draft: { ...EMPTY_DRAFT, email: state.draft.email, result } })),
}))
