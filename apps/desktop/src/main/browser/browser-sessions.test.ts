import { it, expect, describe } from 'vitest'

import { tabKey, BrowserSessions } from './browser-sessions'

describe('сессии браузера по процессам разговоров', () => {
  it('у каждого запуска своя сессия; одинаковые имена в окне расширения различаются номером', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('launch-a', 'web')
    const b = sessions.ensure('launch-b', 'web')

    expect(sessions.ensure('launch-a', 'other')).toBe(a)
    expect([a.title, b.title]).toEqual(['web', 'web 2'])
  })

  it('вкладку одной сессии другая не берёт', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')
    const b = sessions.ensure('b', 'B')

    expect(sessions.hold(a, 'p1', 5, false, 0)).toMatchObject({ key: 'p1/5', owned: false })
    expect(sessions.hold(b, 'p1', 5, false, 0)).toBeNull()
    expect(sessions.holderOf(tabKey('p1', 5))).toBe(a)
  })

  it('последняя взятая - текущая; закрытая человеком уходит, текущей становится оставшаяся', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')

    sessions.hold(a, 'p1', 1, true, 0)
    sessions.hold(a, 'p1', 2, true, 0)
    expect(a.current).toBe('p1/2')

    expect(sessions.tabClosed('p1', 2)).toMatchObject({ session: a, tab: { tabId: 2 } })
    expect(a.current).toBe('p1/1')
    expect(sessions.tabClosed('p1', 99)).toBeNull()
  })

  it('закрытая группа забывается, чужая с тем же id в другом профиле - нет', () => {
    const sessions = new BrowserSessions()

    sessions.groupSeen('p1', 7)
    sessions.groupSeen('p2', 7)
    sessions.groupClosed('p1', 8)
    expect(sessions.groupIn('p1')).toBe(7)
    sessions.groupClosed('p1', 7)
    expect(sessions.groupIn('p1')).toBeNull()
    expect(sessions.groupIn('p2')).toBe(7)
  })

  it('конец хода: уходят свои вкладки, взятые и оставленные человеку остаются', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')

    sessions.hold(a, 'p1', 1, true, 0)!.url = 'https://a/'
    sessions.hold(a, 'p1', 2, true, 0)!.left = 'now'
    sessions.hold(a, 'p1', 3, false, 0)

    expect(sessions.endTurn('a').map((tab) => tab.tabId)).toEqual([1])
    expect([...a.tabs.values()].map((tab) => [tab.tabId, tab.left])).toEqual([
      [2, 'before'],
      [3, null],
    ])
    expect(a.closed).toEqual(['https://a/'])
    expect(sessions.endTurn('a')).toEqual([])
  })

  it('конец сессии с keepLeft: оставленные человеку остаются, и сессия с ними', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')

    sessions.hold(a, 'p1', 1, true, 0)
    sessions.hold(a, 'p1', 2, true, 0)!.left = 'before'

    expect(sessions.end('a', true)?.owned.map((tab) => tab.tabId)).toEqual([1])
    expect([...(sessions.get('a')?.tabs.keys() ?? [])]).toEqual(['p1/2'])
    expect(sessions.end('a')?.owned.map((tab) => tab.tabId)).toEqual([2])
    expect(sessions.get('a')).toBeNull()
  })

  it('конец сессии: свои вкладки закрыть, взятые отпустить', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')

    sessions.hold(a, 'p1', 1, true, 0)
    sessions.hold(a, 'p1', 2, false, 0)

    const end = sessions.end('a')

    expect(end?.owned.map((tab) => tab.tabId)).toEqual([1])
    expect(end?.taken.map((tab) => tab.tabId)).toEqual([2])
    expect(sessions.get('a')).toBeNull()
    expect(sessions.end('a')).toBeNull()
  })

  it('отключённый профиль не забывает вкладки, а помечает их без связи', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')

    sessions.hold(a, 'p1', 1, true, 0)!.attached = true
    sessions.hold(a, 'p2', 1, false, 0)

    expect(sessions.profileOffline('p1').map((tab) => tab.key)).toEqual(['p1/1'])
    expect([...a.tabs.keys()]).toEqual(['p1/1', 'p2/1'])
    expect(a.tabs.get('p1/1')).toMatchObject({ offline: true, attached: false })
    expect(a.tabs.get('p2/1')?.offline).toBe(false)
    expect(sessions.heldIn('p1')).toEqual([{ session: a, tab: a.tabs.get('p1/1') }])
  })

  it('текущей становится другая вкладка, если этой пользоваться нельзя', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')

    sessions.hold(a, 'p1', 1, true, 0)
    sessions.hold(a, 'p1', 2, true, 0)
    sessions.moveCurrentFrom(a, 'p1/2')
    expect(a.current).toBe('p1/1')
    sessions.moveCurrentFrom(a, 'p1/2')
    expect(a.current).toBe('p1/1')
  })

  it('сводка для окна расширения - по профилю', () => {
    const sessions = new BrowserSessions()
    const a = sessions.ensure('a', 'A')

    sessions.hold(a, 'p1', 1, true, 0)
    sessions.hold(a, 'p1', 2, true, 0)
    sessions.hold(a, 'p2', 9, false, 0)

    expect(sessions.summaries('p1')).toEqual([{ id: 'a', title: 'A', tabIds: [1, 2] }])
    expect(sessions.summaries('p3')).toEqual([])
  })
})
