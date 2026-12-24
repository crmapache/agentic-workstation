import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { foldMemoryOf } from '../../lib/fold-memory.utils'
import { CARD_FOLD_STORAGE_KEY } from './artifacts.constants'

type CardFoldStore = {
  /** Карточки, раскрытые до обложки, - по id страницы; нет в списке - одна строка. */
  expanded: Record<string, true>
  toggle: (artifactId: string) => void
}

/**
 * Какие карточки страниц в ленте чата раскрыты до обложки: помнится между вкладками и запусками, как
 * очереди (queue-fold.store.ts). По умолчанию - строка: обложка в половину панели отодвигала разговор
 * (просьба владельца), а саму страницу показывает «Open». Id удалённых страниц остаются - это десятки
 * байт, а не повод для уборки.
 */
export const useCardFoldStore = create<CardFoldStore>()(
  persist(
    (set) => ({
      expanded: {},
      toggle: (artifactId) =>
        set((state) => {
          const expanded = { ...state.expanded }

          if (expanded[artifactId]) delete expanded[artifactId]
          else expanded[artifactId] = true

          return { expanded }
        }),
    }),
    {
      name: CARD_FOLD_STORAGE_KEY,
      merge: (saved, current) => ({
        ...current,
        expanded: foldMemoryOf((saved as { expanded?: unknown } | null)?.expanded),
      }),
    },
  ),
)
