import { Send, WandSparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { TrackerGroup } from '@shared/tracker'
import { canSort } from '@shared/tracker-sort'

import { useGroupSorting } from './tracker-sort.hooks'
import { useTrackerStore } from './tracker.store'
import { queueCardsOf } from './tracker.utils'
import type { ActionItem } from './ActionsMenu/ActionsMenu.types'

/**
 * Что делают со всей группой разом - с колонкой канбана и с днём одинаково: отправить её карточки в
 * очередь сценариев и отсортировать ИИ (ADR 0275).
 */
export const useGroupActions = (group: TrackerGroup): ActionItem[] => {
  const { t } = useTranslation()
  const openSend = useTrackerStore((state) => state.openSend)
  const { sorting, start } = useGroupSorting(group.id)
  const sortable = canSort(group)

  return [
    {
      key: 'send',
      icon: Send,
      label: t('tracker.group.send'),
      // Одни пометки - не очередь: запускать в ней нечего.
      disabled: !queueCardsOf(group).some((card) => card.scenario),
      onSelect: () => openSend({ kind: 'group', groupId: group.id }),
    },
    {
      key: 'sort',
      icon: WandSparkles,
      label: t('tracker.group.sort'),
      description: sortable ? undefined : t('tracker.group.sortTooFew'),
      disabled: !sortable || (sorting !== null && !sorting.failure),
      onSelect: () => void start(),
    },
  ]
}
