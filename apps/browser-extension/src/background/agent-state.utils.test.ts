import { it, expect, describe } from 'vitest'

import {
  ownTabs,
  emptyState,
  orphanTabs,
  agentTraces,
  restoredGroups,
  parseAgentState,
} from './agent-state.utils'

const OWNER = { id: 'chat', title: 'web' }

describe('вкладки агента, о которых IDE больше не знает', () => {
  const channel = {
    tabs: {
      '1': { groupId: 7, url: 'https://a/', generation: 0 },
      '2': { groupId: 7, url: 'https://b/', generation: 0 },
      '3': { groupId: 7, url: 'https://c/', generation: 0 },
      '4': { groupId: 7, url: 'https://d/', generation: 1 },
      '5': { groupId: 7, url: 'https://e/', generation: 0 },
      '6': { groupId: 7, url: 'https://f/', generation: 0, left: { owner: OWNER, at: 0 } },
    },
  }

  it('прежние связи, не в сводке: в группе - закрыть, вытащенную человеком - только отпустить', () => {
    // 2 IDE держит; 3 человек вытащил из группы; 4 открыта уже этой связью; 5 закрыта; 6 оставлена
    // человеку.
    const live = new Map([
      [1, 7],
      [2, 7],
      [3, -1],
      [4, 7],
      [6, 7],
    ])

    expect(orphanTabs(channel, new Set([2]), 1, live)).toEqual([
      { tabId: 1, close: true },
      { tabId: 3, close: false },
    ])
  })

  it('IDE не вернулась: все её вкладки, какой бы связи они ни были, кроме оставленных человеку', () => {
    const live = new Map([
      [1, 7],
      [4, 7],
      [6, 7],
    ])

    expect(
      orphanTabs(channel, new Set(), Number.POSITIVE_INFINITY, live).map((item) => item.tabId),
    ).toEqual([1, 4])
  })
})

describe('после перезапуска Chrome', () => {
  it('группы агента узнаются по имени и цвету: общая, прежние и переименованная человеком', () => {
    const groups = [
      { id: 1, title: 'AW', color: 'orange' },
      { id: 2, title: 'AW · Checks 3', color: 'orange' },
      { id: 3, title: 'AW', color: 'blue' },
      { id: 4, title: 'AWS', color: 'orange' },
      { id: 5, title: 'Robots', color: 'green' },
    ]
    const ids = (known: Parameters<typeof restoredGroups>[1]) =>
      restoredGroups(groups, known).map((group) => group.id)

    expect(ids(null)).toEqual([1, 2])
    expect(ids({ id: 9, title: 'Robots', color: 'green' })).toEqual([1, 2, 5])
  })

  it('следы агента - адреса вкладок обеих IDE, кроме оставленных человеку', () => {
    const state = emptyState()

    state.dev.tabs['5'] = { groupId: 2, url: 'https://x/', generation: 0 }
    state.installed.tabs['6'] = { groupId: 2, url: 'https://y/', generation: 0 }
    state.installed.tabs['7'] = {
      groupId: 2,
      url: 'https://form/',
      generation: 0,
      left: { owner: OWNER, at: 0 },
    }

    expect(agentTraces(state).urls).toEqual(new Set(['https://x/', 'https://y/']))
  })
})

describe('состояние из хранилища', () => {
  it('битое и чужое - пустое, а не исключение', () => {
    expect(parseAgentState(undefined)).toEqual(emptyState())
    expect(parseAgentState({ dev: 'x', installed: { tabs: null }, group: 'AW' })).toEqual(
      emptyState(),
    )
  })

  it('состояние прежней сборки читается: вкладки остаются, имена групп не нужны', () => {
    const tab = { groupId: 7, url: 'https://a/', generation: 0 }
    const state = parseAgentState({
      installed: { tabs: { '1': tab }, groups: { '7': 'AW · web' } },
      dev: { tabs: {}, groups: {} },
    })

    expect([...ownTabs(state)]).toEqual([[1, tab]])
    expect(state.group).toBeNull()
  })
})
