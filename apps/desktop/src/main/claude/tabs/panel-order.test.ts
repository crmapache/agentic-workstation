import { it, expect, describe } from 'vitest'

import { moveUnit, placesOf, stripOrder, unitBeside } from './panel-order'
import { PanelTabs } from './panel-tabs'

const STATS = 'panel:statistics'

describe('место вкладки панели в полосе', () => {
  it('встаёт за последним из левых соседей, что ещё стоят; новая группа - правее', () => {
    const panels = [{ id: STATS, unitsLeft: ['a', 'b'] }]

    expect(stripOrder(['a', 'b', 'c'], panels)).toEqual(['a', 'b', STATS, 'c'])
    expect(stripOrder(['a', 'c'], panels)).toEqual(['a', STATS, 'c'])
    expect(stripOrder(['c'], panels)).toEqual([STATS, 'c'])
  })

  it('перенос единицы и новые соседи слева', () => {
    const moved = moveUnit(['a', STATS, 'b'], 'b', STATS)

    expect(moved).toEqual(['a', 'b', STATS])
    expect(placesOf(moved ?? [], new Set([STATS]))).toEqual([{ id: STATS, unitsLeft: ['a', 'b'] }])
    expect(moveUnit(['a', STATS], STATS, null)).toBeNull()
    expect(unitBeside(['a', STATS, 'b'], STATS)).toBe('b')
    expect(unitBeside(['a', STATS], STATS)).toBe('a')
    expect(unitBeside([STATS], STATS)).toBeNull()
  })
})

describe('вкладки панели', () => {
  const setup = () => {
    const conversations = [
      { id: 'a', groupId: 'a', projectPath: '/p' },
      { id: 'a2', groupId: 'a', projectPath: '/p' },
      { id: 'b', groupId: 'b', projectPath: '/p' },
    ]
    const active: Record<string, string> = { '/p': 'a' }
    const moves: [string, string | null][] = []
    const panels = new PanelTabs({
      conversations: () => conversations,
      activeByProject: () => active,
      setActive: (path, id) => {
        if (id) active[path] = id
        else delete active[path]
      },
      moveGroup: (groupId, before) => moves.push([groupId, before]),
      changed: () => undefined,
    })

    return { panels, active, moves }
  }

  it('открывается в конце и выбирается; закрытая отдаёт выбор соседу слева', () => {
    const { panels, active } = setup()

    panels.open('/p', 'statistics')

    expect(active['/p']).toBe(STATS)
    expect(panels.view()).toEqual([{ id: STATS, kind: 'statistics', projectPath: '/p', at: 2 }])

    panels.close('/p', STATS)

    expect(active['/p']).toBe('b')
    expect(panels.view()).toEqual([])
  })

  it('группа разговоров, перенесённая через вкладку панели, уезжает к своим', () => {
    const { panels, moves } = setup()

    panels.open('/p', 'statistics')
    panels.move('/p', STATS, 'a')

    expect(panels.view()[0]?.at).toBe(0)
    expect(moves).toEqual([])

    panels.move('/p', 'b', STATS)

    expect(moves).toEqual([['b', 'a']])
  })
})
