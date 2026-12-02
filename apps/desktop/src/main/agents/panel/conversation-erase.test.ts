import { it, expect, describe } from 'vitest'

import type { ForkOrigin, Conversation } from '@shared/conversation'

import type { ConversationRuntime } from '../conversation/conversation-runtime'
import type { ClosedTab } from './closed-tabs'
import type { EraseHost } from './conversation-erase'
import { eraseChat, openTabOf, eraseConversation } from './conversation-erase'
import type { StoredConversation } from './panel-state'

const forkOf = (sourceSessionId: string): ForkOrigin => ({
  sourceSessionId,
  sourceTitle: 'Source',
  at: 'm1',
})

type Tab = Pick<Conversation, 'id' | 'projectPath' | 'sessionId' | 'fork'>

const tab = (id: string, sessionId: string, fork: ForkOrigin | null = null): Tab => ({
  id,
  projectPath: '/p',
  sessionId,
  fork,
})

const closedOf = (one: Tab): ClosedTab => ({
  stored: {
    ...one,
    title: '',
    model: null,
    effort: null,
    permissionMode: 'default',
    queue: [],
    updatedAt: 0,
  },
  place: { groupsLeft: [], tabsLeft: [] },
  closedAt: 0,
  hasDraft: false,
})

/**
 * Панель понарошку: вкладки, закрытые, журналы на диске (born) и что с ними сделали. dispose
 * может падать - как упрямый процесс.
 */
const hostOf = (
  open: readonly Tab[],
  closed: readonly Tab[],
  born: readonly string[],
  options: { disposeFails?: boolean; deleted?: boolean } = {},
) => {
  const disposed: string[] = []
  const deletedSessions: string[] = []
  const forgotten: string[] = []
  const runtimes = new Map(
    open.map((meta) => [
      meta.id,
      {
        meta,
        dispose: () => {
          disposed.push(meta.id)

          return options.disposeFails ? Promise.reject(new Error('stuck')) : Promise.resolve()
        },
      } as unknown as ConversationRuntime,
    ]),
  )
  let closedTabs = closed.map(closedOf)
  const host: EraseHost = {
    runtimes,
    tabs: {
      drop: (id) => {
        const runtime = runtimes.get(id)

        if (!runtime) throw new Error(`Разговора ${id} нет`)

        runtimes.delete(id)

        return runtime
      },
      stored: () => closedTabs,
      forgetClosed: (fits: (stored: StoredConversation) => boolean) => {
        const gone = closedTabs.filter((one) => fits(one.stored)).map((one) => one.stored.id)

        closedTabs = closedTabs.filter((one) => !gone.includes(one.stored.id))

        return gone
      },
    },
    driver: {
      hasJournal: (_path, sessionId) => Promise.resolve(born.includes(sessionId)),
      deleteSession: (_path, sessionId) => {
        deletedSessions.push(sessionId)

        return Promise.resolve(options.deleted ?? true)
      },
      forgetConversation: (id) => forgotten.push(id),
    },
    forget: () => undefined,
  }

  return {
    host,
    disposed,
    deletedSessions,
    forgotten,
    openIds: () => [...runtimes.keys()],
    closedIds: () => closedTabs.map((one) => one.stored.id),
  }
}

describe('удаление разговора насовсем', () => {
  it('уходят разговор, его закрытая копия и нерождённые форки; родившийся форк остаётся', async () => {
    const panel = hostOf(
      [tab('a', 's1'), tab('unborn', 's2', forkOf('s1')), tab('born', 's3', forkOf('s1'))],
      [tab('old-a', 's1'), tab('closed-unborn', 's4', forkOf('s1')), tab('other', 's5')],
      ['s1', 's3'],
    )
    const { erased, complete } = await eraseConversation(panel.host, 'a')

    expect(complete).toBe(true)
    // Закрытые копии - тоже: окно забудет их черновики.
    expect(erased).toEqual({
      projectPath: '/p',
      sessionId: 's1',
      conversationIds: ['a', 'unborn', 'old-a', 'closed-unborn'],
    })
    expect(panel.openIds()).toEqual(['born'])
    expect(panel.closedIds()).toEqual(['other'])
    expect(panel.disposed).toEqual(['a', 'unborn'])
    expect(panel.forgotten).toEqual(['a', 'unborn'])
    expect(panel.deletedSessions).toEqual(['s1'])
  })

  it('процесс не погас - сессию всё равно стирают', async () => {
    const panel = hostOf([tab('a', 's1')], [], ['s1'], { disposeFails: true })

    expect((await eraseConversation(panel.host, 'a')).complete).toBe(true)
    expect(panel.deletedSessions).toEqual(['s1'])
  })

  it('провайдер стёр не всё - так и сказано', async () => {
    const panel = hostOf([tab('a', 's1')], [], ['s1'], { deleted: false })

    expect((await eraseConversation(panel.host, 'a')).complete).toBe(false)
  })

  it('разговор не начинался - у провайдера стирать нечего, чужие пустые не трогаются', async () => {
    const panel = hostOf([tab('a', ''), tab('b', '')], [tab('c', '')], [])
    const { complete } = await eraseConversation(panel.host, 'a')

    expect(complete).toBe(true)
    expect(panel.deletedSessions).toEqual([])
    expect(panel.openIds()).toEqual(['b'])
    expect(panel.closedIds()).toEqual(['c'])
  })

  it('чужого разговора нет - ошибка, ничего не тронуто', async () => {
    const panel = hostOf([tab('a', 's1')], [], ['s1'])

    await expect(eraseConversation(panel.host, 'nope')).rejects.toThrow()
    expect(panel.openIds()).toEqual(['a'])
  })

  it('из истории: вкладки нет - стирается сессия, её закрытые копии и нерождённые форки', async () => {
    const panel = hostOf(
      [tab('b', 's5'), tab('unborn', 's2', forkOf('s1'))],
      [tab('old-a', 's1'), tab('other', 's6')],
      ['s1', 's5'],
    )
    const { erased, complete } = await eraseChat(panel.host, {
      projectPath: '/p',
      sessionId: 's1',
      conversationId: null,
    })

    expect(complete).toBe(true)
    expect(erased.conversationIds).toEqual(['unborn', 'old-a'])
    expect(panel.openIds()).toEqual(['b'])
    expect(panel.closedIds()).toEqual(['other'])
    expect(panel.deletedSessions).toEqual(['s1'])
  })

  it('закрытая пустая вкладка без сессии - уходит только она', async () => {
    const panel = hostOf([tab('a', '')], [tab('empty', ''), tab('other', '')], [])
    const { erased } = await eraseChat(panel.host, {
      projectPath: '/p',
      sessionId: '',
      conversationId: null,
      closedId: 'empty',
    })

    expect(erased.conversationIds).toEqual(['empty'])
    expect(panel.closedIds()).toEqual(['other'])
    expect(panel.openIds()).toEqual(['a'])
    expect(panel.deletedSessions).toEqual([])
  })

  it('вкладка сессии - по проекту и id сессии; пустая сессия ни к чему не ведёт', () => {
    const { host } = hostOf([tab('a', 's1'), tab('b', '')], [], [])

    expect(openTabOf(host.runtimes, '/p', 's1')).toBe('a')
    expect(openTabOf(host.runtimes, '/q', 's1')).toBeNull()
    expect(openTabOf(host.runtimes, '/p', '')).toBeNull()
  })
})
