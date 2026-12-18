import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { foldMemoryOf } from '../../lib/fold-memory.utils'
import { HARNESS_FOLD_STORAGE_KEY } from './harness.constants'

type HarnessFoldStore = {
  /** Раскрытые уровни и группы - по ключу foldKeyOf; нет в списке - свёрнуто. */
  expanded: Record<string, true>
  toggle: (key: string) => void
}

/**
 * Какие уровни и группы харнесса раскрыты (ADR 0235): помнится между вкладками и запусками - вид
 * перерисовывается при каждой смене проекта, и своё состояние отрисовки сбрасывало бы его. По
 * умолчанию всё свёрнуто: двести плиток уровня подряд приходилось листать до следующего уровня.
 * Ключи исчезнувших групп остаются - это десятки байт, а не повод для уборки.
 */
export const useHarnessFoldStore = create<HarnessFoldStore>()(
  persist(
    (set) => ({
      expanded: {},
      toggle: (key) =>
        set((state) => {
          const expanded = { ...state.expanded }

          if (expanded[key]) delete expanded[key]
          else expanded[key] = true

          return { expanded }
        }),
    }),
    {
      name: HARNESS_FOLD_STORAGE_KEY,
      merge: (saved, current) => ({
        ...current,
        expanded: foldMemoryOf((saved as { expanded?: unknown } | null)?.expanded),
      }),
    },
  ),
)
