import { it, expect, describe } from 'vitest'

import type { TrackerCard, TrackerBoard, TrackerProject } from '@shared/tracker'

import { foundOf } from './TrackerSearch.utils'

const project = (id: string, title: string, cardId: string): TrackerProject => ({
  id,
  title,
  description: '',
  flows: [
    {
      id: `${id}-f`,
      title: 'Неделя',
      subtitle: '',
      groups: [
        {
          id: `${id}-g`,
          title: 'Среда',
          subtitle: '',
          day: null,
          tasks: [{ id: cardId } as TrackerCard],
        },
      ],
    },
  ],
})

const board = (...projects: TrackerProject[]): TrackerBoard => ({
  projectPath: '/p',
  projects,
  archived: [],
})

describe('найденное с местом на доске', () => {
  it('по порядку ответа, с вкладкой и путём; проект в пути - только когда вкладок несколько', () => {
    const two = board(project('p1', 'Main', 'a'), project('p2', 'Входящие', 'b'))
    const hits = [
      { cardId: 'b', snippet: null },
      { cardId: 'a', snippet: { place: 'comment' as const, text: 'нашлось' } },
    ]

    expect(foundOf(two, hits)).toMatchObject([
      { card: { id: 'b' }, trackerProjectId: 'p2', path: 'Входящие › Неделя › Среда' },
      { card: { id: 'a' }, trackerProjectId: 'p1', snippet: { text: 'нашлось' } },
    ])
    expect(foundOf(board(project('p1', 'Main', 'a')), hits)).toMatchObject([
      { card: { id: 'a' }, path: 'Неделя › Среда' },
    ])
  })
})
