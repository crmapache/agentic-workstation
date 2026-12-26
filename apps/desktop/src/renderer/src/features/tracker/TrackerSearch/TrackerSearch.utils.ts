import type { TrackerBoard } from '@shared/tracker'
import type { TrackerHit } from '@shared/tracker-search'

import { findNode } from '../tracker.utils'
import type { FoundCard } from './TrackerSearch.types'

const PATH_SEPARATOR = ' › '

/**
 * Найденное с карточками доски: сама карточка, её вкладка и путь «лист › колонка или день». Лист один
 * - в пути он ничего не говорит и не пишется. Карточки, которой на доске уже нет, - нет и здесь.
 */
export const foundOf = (board: TrackerBoard, hits: readonly TrackerHit[]): FoundCard[] =>
  hits.flatMap(({ cardId, snippet }) => {
    const node = findNode(board.lists, cardId)

    if (node?.kind !== 'card') return []

    const { card, group, list } = node

    return [
      {
        card,
        listId: list.id,
        path: (board.lists.length > 1 ? [list.title, group.title] : [group.title]).join(
          PATH_SEPARATOR,
        ),
        snippet,
      },
    ]
  })
