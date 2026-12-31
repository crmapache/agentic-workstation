import type { TrackerSpot } from '@shared/tracker-spot'
import { numberedTitle } from '@shared/tracker-text'

import { groupOn, groupIdOf, groupTitle } from './tracker-groups'
import { refOf, textOf, numberOf } from './tracker-records'
import type { TrackerTree } from './tracker-tree'

/**
 * Где на доске карточка или группа из адреса в чате (ADR 0317): лист и подпись. null - её удалили или
 * лист в архиве: показывать на доске нечего.
 */
export const spotOf = (tree: TrackerTree, id: string): TrackerSpot | null => {
  const card = tree.alive(id, 'card')
  const place = groupOn(tree, card ? groupIdOf(tree, card) : id)
  const listId = place?.kind === 'column' ? refOf(place.holder, 'flow') : place?.holder.id
  const list = tree.alive(listId ?? '', 'project')

  if (!place || !list || numberOf(list, 'archivedAt') !== null) return null
  if (card) {
    const title = numberedTitle({ title: textOf(card, 'title'), number: numberOf(card, 'number') })

    return { id, title, listId: list.id }
  }

  // Недельный лист целиком подписан собой, колонка и день - ещё и листом: «To do» есть на каждом.
  const names = [...new Set([textOf(list, 'title'), groupTitle(place)])]

  return { id, title: names.join(' · '), listId: list.id }
}
