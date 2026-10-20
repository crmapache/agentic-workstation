import { create } from 'zustand'

import type { RangeKey, StatsScreen, AchievementFilter } from './stats.types'

type StatsStore = {
  /** Диапазон обзора: сегодня первым - чаще всего ищут цифру за идущий день. */
  range: RangeKey
  setRange: (range: RangeKey) => void
  /** Обзор или экран ачивок за ним. */
  screen: StatsScreen
  setScreen: (screen: StatsScreen) => void
  filter: AchievementFilter
  setFilter: (filter: AchievementFilter) => void
}

/** Интерфейсное состояние вкладки Statistics: диапазон, экран, фильтр ачивок. */
export const useStatsStore = create<StatsStore>()((set) => ({
  range: '1d',
  setRange: (range) => set({ range }),
  screen: 'overview',
  setScreen: (screen) => set({ screen }),
  filter: 'all',
  setFilter: (filter) => set({ filter }),
}))
