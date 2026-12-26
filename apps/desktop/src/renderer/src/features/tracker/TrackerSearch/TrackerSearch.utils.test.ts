import { it, expect, describe } from 'vitest'

import type { TrackerList, TrackerBoard } from '@shared/tracker'

import { cardOf, listOf, columnOf } from '../tracker-fixture'
import { foundOf } from './TrackerSearch.utils'

const list = (id: string, title: string, cardId: string): TrackerList => ({
  ...listOf(id, [columnOf(`${id}-g`, [cardOf(cardId)], { title: 'Среда' })]),
  title,
})

const board = (...lists: TrackerList[]): TrackerBoard => ({
  projectPath: '/p',
  lists,
  archived: [],
})

describe('найденное с местом на доске', () => {
  it('по порядку ответа, с вкладкой и путём; лист в пути - только когда вкладок несколько', () => {
    const two = board(list('p1', 'Main', 'a'), list('p2', 'Входящие', 'b'))
    const hits = [
      { cardId: 'b', snippet: null },
      { cardId: 'a', snippet: { place: 'comment' as const, text: 'нашлось' } },
    ]

    expect(foundOf(two, hits)).toMatchObject([
      { card: { id: 'b' }, listId: 'p2', path: 'Входящие › Среда' },
      { card: { id: 'a' }, listId: 'p1', snippet: { text: 'нашлось' } },
    ])
    expect(foundOf(board(list('p1', 'Main', 'a')), hits)).toMatchObject([
      { card: { id: 'a' }, path: 'Среда' },
    ])
  })
})
