import type { RefObject } from 'react'

import type { StatsView } from '@shared/claude-stats'
import type { Project } from '@shared/workspace'

import type { DressedGroup } from '../stats.types'

export type StatisticsViewProps = { project: Project }

export type StatsHeadProps = {
  view: StatsView | undefined
  groups: readonly DressedGroup[] | null
  /** Весь экран - то, что кнопка в шапке сохраняет картинкой. */
  screen: RefObject<HTMLDivElement | null>
}

export type PosterPartsViewProps = { today: string }
