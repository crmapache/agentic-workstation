import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { foldMemoryOf } from '../../lib/fold-memory.utils'
import { QUEUE_FOLD_STORAGE_KEY } from './scenarios.constants'

type QueueFoldStore = {
  /** Свёрнутые очереди - по id; нет в списке - развёрнута. */
  folded: Record<string, true>
  toggle: (queueId: string) => void
}

/**
 * Какие очереди свёрнуты до шапки (ADR 0231): помнится между вкладками и запусками - очередь
 * перерисовывается при каждой смене проекта и вкладки, и своё состояние отрисовки сбрасывало бы
 * её на «развёрнута». По умолчанию развёрнута: очередь - главное содержимое вкладки. Id
 * убранных очередей остаются в списке - это десятки байт, а не повод для уборки.
 */
export const useQueueFoldStore = create<QueueFoldStore>()(
  persist(
    (set) => ({
      folded: {},
      toggle: (queueId) =>
        set((state) => {
          const folded = { ...state.folded }

          if (folded[queueId]) delete folded[queueId]
          else folded[queueId] = true

          return { folded }
        }),
    }),
    {
      name: QUEUE_FOLD_STORAGE_KEY,
      merge: (saved, current) => ({
        ...current,
        folded: foldMemoryOf((saved as { folded?: unknown } | null)?.folded),
      }),
    },
  ),
)
