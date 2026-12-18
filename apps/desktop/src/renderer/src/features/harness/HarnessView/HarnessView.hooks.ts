import type { SectionCollapse } from '@agentic-workstation/ui/Section.types'

import { useHarnessFoldStore } from '../harness-fold.store'
import { useHarnessStore } from '../harness.store'
import { foldKeyOf } from '../harness.utils'

/**
 * Свёртка уровней и групп вида (ADR 0235): по умолчанию свёрнуто, раскрытое IDE помнит по
 * провайдеру. Пока идёт поиск, найденное раскрыто всё: иначе совпадения прятались бы в свёрнутых
 * группах. Свёрнутое в поиске забывается со сменой запроса и память вне поиска не трогает.
 */
export const useHarnessFold = (): ((key: string) => SectionCollapse) => {
  const provider = useHarnessStore((store) => store.provider)
  const searching = useHarnessStore((store) => store.query.trim() !== '')
  const searchFolded = useHarnessStore((store) => store.searchFolded)
  const toggleSearchFold = useHarnessStore((store) => store.toggleSearchFold)
  const expanded = useHarnessFoldStore((store) => store.expanded)
  const toggle = useHarnessFoldStore((store) => store.toggle)

  return (key) => {
    const id = foldKeyOf(provider, key)

    return searching
      ? { expanded: !searchFolded[id], onToggle: () => toggleSearchFold(id) }
      : { expanded: expanded[id] === true, onToggle: () => toggle(id) }
  }
}
