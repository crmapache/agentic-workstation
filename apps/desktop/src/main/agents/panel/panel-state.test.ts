import { it, expect, describe } from 'vitest'

import { CLAUDE_CAPABILITIES } from '@shared/panel-capabilities'

import type { ClosedTab } from './closed-tabs'
import { closedView } from './closed-tabs'
import type { ParseRules } from './panel-state'
import {
  toStored,
  panelRules,
  toOpenStored,
  parseStoredPanel,
  freshConversation,
} from './panel-state'

/** Файл панели по правилам Claude, если не названы другие: без вкладок без id сессии. */
const parsePanelFile = (
  value: unknown,
  rules: ParseRules = panelRules(CLAUDE_CAPABILITIES, false),
) => parseStoredPanel(value, rules)

/** Закрытая вкладка, как её пишет полоса вкладок (agents/panel/closed-tabs.ts). */
const closed = (id: string, closedAt = 0): ClosedTab => ({
  stored: {
    id,
    projectPath: '/p',
    sessionId: `s-${id}`,
    title: id,
    titleSource: 'llm',
    outcome: 'done',
    model: null,
    effort: null,
    permissionMode: 'default',
    queue: [],
    fork: null,
    updatedAt: 0,
  },
  place: { groupsLeft: [], tabsLeft: [] },
  closedAt,
  hasDraft: false,
})

describe('сохранённые разговоры', () => {
  it('очередь переживает перезапуск текстом, битые записи в ней отбрасываются', () => {
    const conversation = freshConversation({
      id: 'c1',
      projectPath: '/p',
      sessionId: 's1',
      title: 'Fix',
      model: null,
      effort: 'high',
      permissionMode: 'plan',
      queue: [
        {
          id: 'q1',
          text: 'not sent yet',
          imageCount: 2,
          draft: { tokens: [{ kind: 'text', value: 'not sent yet' }], quotes: [] },
        },
      ],
      fork: { sourceSessionId: 's0', sourceTitle: 'Origin', at: 'a1' },
      updatedAt: 5,
    })
    const stored = JSON.parse(
      JSON.stringify({
        conversations: [toStored(conversation)],
        activeByProject: { '/p': 'c1' },
        // Файл до ADR 0126: список доверенных папок читается мимо, а не ломает разбор.
        trustedProjects: ['/p', 'relative'],
      }),
    ) as { conversations: { queue: unknown[] }[] }

    stored.conversations[0]?.queue.push({ id: 'q2' }, 'junk')

    const parsed = parsePanelFile(stored)

    expect(parsed.conversations[0]).toMatchObject({
      effort: 'high',
      permissionMode: 'plan',
      queue: [
        {
          id: 'q1',
          text: 'not sent yet',
          imageCount: 0,
          draft: { tokens: [{ kind: 'text', value: 'not sent yet' }], quotes: [] },
        },
      ],
      fork: { sourceSessionId: 's0', sourceTitle: 'Origin', at: 'a1' },
    })
    expect(parsed).not.toHaveProperty('trustedProjects')
  })

  it('форк, который несёт разговор целиком вместо разреза, помнит это после перезапуска', () => {
    const fork = { sourceSessionId: 's0', sourceTitle: 'Origin', at: 'a1' }
    const parsed = parsePanelFile({
      conversations: [
        { id: 'c1', projectPath: '/p', sessionId: 's1', fork: { ...fork, whole: true } },
        { id: 'c2', projectPath: '/p', sessionId: 's2', fork: { ...fork, whole: 'yes' } },
      ],
    })

    expect(parsed.conversations[0]?.fork).toEqual({ ...fork, whole: true })
    expect(parsed.conversations[1]?.fork).toEqual(fork)
  })

  it('контекст вкладки переживает перезапуск, а без окна или битый не пишется', () => {
    const conversation = freshConversation({
      id: 'c1',
      projectPath: '/p',
      sessionId: 's1',
      title: 'Fix',
      model: null,
      effort: null,
      permissionMode: 'default',
      queue: [],
      fork: null,
      updatedAt: 0,
    })
    const known = {
      ...conversation,
      usage: { contextTokens: 52_000, contextWindow: 200_000 },
    }
    const unknown = {
      ...conversation,
      usage: { contextTokens: 9_000, contextWindow: 0 },
    }
    const parsed = parsePanelFile(
      JSON.parse(
        JSON.stringify({
          conversations: [
            toStored(known),
            toStored({ ...unknown, id: 'c2' }),
            { ...toStored({ ...conversation, id: 'c3' }), context: { tokens: 'x', window: -1 } },
          ],
        }),
      ),
    )
    const restored = parsed.conversations.map((stored) => freshConversation(stored).usage)

    expect(restored).toEqual([
      { contextTokens: 52_000, contextWindow: 200_000 },
      { contextTokens: 0, contextWindow: 0 },
      { contextTokens: 0, contextWindow: 0 },
    ])
  })

  it('работа, которую оборвал уход IDE, переживает перезапуск, а закрытая человеком - нет (ADR 0165)', () => {
    const idle = freshConversation({
      id: 'c1',
      projectPath: '/p',
      sessionId: 's1',
      title: 'Fix',
      model: null,
      effort: null,
      permissionMode: 'default',
      queue: [],
      fork: null,
      updatedAt: 0,
    })
    const running = { ...idle, id: 'c2', status: 'running' as const }
    const background = { ...idle, id: 'c3', backgroundWork: true }
    const offered = { ...idle, id: 'c4', cutShort: 'offered' as const }
    const parsed = parsePanelFile(
      JSON.parse(
        JSON.stringify({
          conversations: [
            toOpenStored(idle),
            toOpenStored(running),
            toOpenStored(background),
            toOpenStored(offered),
            { ...toStored({ ...idle, id: 'c5' }), cutShort: 'later' },
          ],
        }),
      ),
    )
    const restored = parsed.conversations.map((stored) => freshConversation(stored).cutShort)

    expect(restored).toEqual([undefined, 'due', 'due', 'offered', undefined])
    // Закрытая вкладка (toStored): работу остановил человек, вернувшейся нечего продолжать.
    expect(toStored(running).cutShort).toBeUndefined()
    expect(freshConversation(toStored(running)).status).toBe('idle')
  })

  it('закреплённая вкладка остаётся закреплённой после перезапуска, мусор в поле - нет (ADR 0100)', () => {
    const tab = freshConversation({
      id: 'c1',
      projectPath: '/p',
      sessionId: 's1',
      title: 'Fix',
      model: null,
      effort: null,
      permissionMode: 'default',
      queue: [],
      fork: null,
      updatedAt: 0,
    })
    const parsed = parsePanelFile(
      JSON.parse(
        JSON.stringify({
          conversations: [
            toOpenStored({ ...tab, pinned: true }),
            toOpenStored({ ...tab, id: 'c2' }),
            { ...toStored({ ...tab, id: 'c3' }), pinned: 'yes' },
          ],
        }),
      ),
    )

    expect(parsed.conversations.map((stored) => freshConversation(stored).pinned)).toEqual([
      true,
      undefined,
      undefined,
    ])
  })

  it('выбранной остаётся только вкладка разговора: снятые вкладки панели после перезапуска пропадают', () => {
    const parsed = parsePanelFile({
      conversations: [{ id: 'c1', projectPath: '/p', sessionId: 's1' }],
      activeByProject: { '/p': 'c1', '/q': 'panel:scenarios', '/r': 'panel:statistics' },
      panelTabs: [{ kind: 'scenarios', projectPath: '/q', unitsLeft: [] }],
    })

    expect(parsed.activeByProject).toEqual({ '/p': 'c1' })
    expect(parsed).not.toHaveProperty('panelTabs')
  })
})

describe('команды проекта', () => {
  it('имена переживают перезапуск; чужая папка и битые имена отбрасываются', () => {
    const parsed = parsePanelFile({
      commandsByProject: {
        '/p': ['compact', 'mcp__srv__prompt', 7, ''],
        relative: ['compact'],
        '/q': 'compact',
      },
    })

    expect(parsed.commandsByProject).toEqual({ '/p': ['compact', 'mcp__srv__prompt'] })
    expect(parsePanelFile({}).commandsByProject).toEqual({})
  })
})

describe('закрытые вкладки на диске', () => {
  it('переживают перезапуск: место и черновик с диска, битое выпадает', () => {
    const file = JSON.parse(
      JSON.stringify({
        conversations: [],
        closed: [
          { ...closed('a', 7), place: { groupsLeft: ['g'], tabsLeft: ['x', 3] }, hasDraft: true },
          { stored: { id: 'broken' } },
        ],
      }),
    ) as unknown

    const [tab] = parsePanelFile(file).closed

    expect(parsePanelFile(file).closed).toHaveLength(1)
    expect(tab).toMatchObject({ closedAt: 7, hasDraft: true, place: { tabsLeft: ['x'] } })
    expect(tab && closedView(tab)).toMatchObject({ id: 'a', title: 'a', titleSource: 'llm' })
  })
})

describe('правила провайдера при разборе', () => {
  const tab = (fields: Record<string, unknown>) => ({
    id: 'c1',
    projectPath: '/p',
    sessionId: '',
    title: 't',
    ...fields,
  })
  const codexLike = {
    efforts: ['low', 'high'] as const,
    modes: ['default', 'plan'] as const,
    contextWindow: false,
    sessionless: true,
  }

  it('вкладка без id сессии остаётся у провайдера с sessionless и выпадает без него', () => {
    const file = {
      conversations: [tab({})],
      closed: [{ ...closed('a'), stored: tab({ id: 'a' }) }],
    }

    expect(parsePanelFile(file).conversations).toHaveLength(0)
    expect(parsePanelFile(file).closed).toHaveLength(0)
    expect(parsePanelFile(file, codexLike).conversations).toHaveLength(1)
    expect(parsePanelFile(file, codexLike).closed).toHaveLength(1)
  })

  it('чужой уровень усилия - null, чужой режим и старое manual - default', () => {
    const file = {
      conversations: [
        tab({ id: 'a', effort: 'max', permissionMode: 'bypassPermissions' }),
        tab({ id: 'b', effort: 'high', permissionMode: 'manual' }),
        tab({ id: 'c', effort: 'low', permissionMode: 'plan' }),
      ],
    }
    const parsed = parsePanelFile(file, codexLike).conversations

    expect(parsed.map((item) => [item.effort, item.permissionMode])).toEqual([
      [null, 'default'],
      ['high', 'default'],
      ['low', 'plan'],
    ])
  })
})
