import type { TrackerBoard } from '@shared/tracker'
import type { TrackerHit } from '@shared/tracker-search'

import { findNode } from '../tracker.utils'
import type { FoundCard } from './TrackerSearch.types'

const PATH_SEPARATOR = ' › '

/**
 * Найденное с карточками доски: сама карточка, её вкладка и путь «проект › поток › группа». Проект
 * один - в пути он ничего не говорит и не пишется. Карточки, которой на доске уже нет, - нет и здесь.
 */
export const foundOf = (board: TrackerBoard, hits: readonly TrackerHit[]): FoundCard[] =>
  hits.flatMap(({ cardId, snippet }) => {
    const node = findNode(board.projects, cardId)

    if (node?.kind !== 'card') return []

    const { card, group, flow, project } = node
    const place = [flow.title, group.title]

    return [
      {
        card,
        trackerProjectId: project.id,
        path: (board.projects.length > 1 ? [project.title, ...place] : place).join(PATH_SEPARATOR),
        snippet,
      },
    ]
  })
