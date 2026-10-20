import { create } from 'zustand'

import { HOLIDAY_OVERRIDES } from './holiday.constants'
import type { HolidayOverride } from './holiday.types'

type HolidayStore = {
  /** Переключатель для просмотра; в сборке не читается вовсе (holiday.hooks.ts). */
  override: HolidayOverride
  /** Следующее значение по кругу: auto → on → off. */
  cycle: () => void
}

/**
 * Праздничный слой в dev: посмотреть гирлянду и снег в обычный день. Состояние окна, а
 * не настройка: в сборке слой решает только календарь.
 */
export const useHolidayStore = create<HolidayStore>()((set) => ({
  override: 'auto',
  cycle: () =>
    set((state) => ({
      override:
        HOLIDAY_OVERRIDES[
          (HOLIDAY_OVERRIDES.indexOf(state.override) + 1) % HOLIDAY_OVERRIDES.length
        ] ?? 'auto',
    })),
}))
