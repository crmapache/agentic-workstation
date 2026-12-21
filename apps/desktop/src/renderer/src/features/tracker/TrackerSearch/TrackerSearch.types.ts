import type { TrackerCard, TrackerBoard } from '@shared/tracker'
import type { TrackerSnippet, TrackerSearchWord } from '@shared/tracker-search'
import type { Project } from '@shared/workspace'

import type { useListBox } from '@agentic-workstation/ui/ListBox.hooks'

export type TrackerSearchProps = { project: Project; board: TrackerBoard }

/** Найденная карточка с её местом на доске: вкладка, куда идти, и путь словами. */
export type FoundCard = {
  card: TrackerCard
  trackerProjectId: string
  path: string
  snippet: TrackerSnippet | null
}

/**
 * Что показать по запросу. query - запрос, на который это ответ (набранный мог уйти вперёд:
 * isStale); total - сколько подошло всего, found - первые из них.
 */
export type CardSearch = {
  query: string
  words: TrackerSearchWord[]
  found: FoundCard[]
  total: number
  isStale: boolean
}

export type SearchResultsProps = {
  search: CardSearch
  list: ReturnType<typeof useListBox>
  onPick: (index: number) => void
}

export type SearchHitProps = {
  id: string
  found: FoundCard
  words: readonly TrackerSearchWord[]
  active: boolean
  onSelect: () => void
  onActivate: () => void
}
