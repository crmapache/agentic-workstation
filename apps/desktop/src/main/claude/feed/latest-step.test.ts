import { it, expect, describe } from 'vitest'

import type { FeedItem, ToolAction } from '@shared/conversation-feed'

import { latestStep } from './latest-step'

const tool = (action: ToolAction, patch: object = {}) =>
  ({
    id: 't',
    kind: 'tool',
    action,
    status: 'running',
    startedAt: 5,
    parentToolUseId: null,
    ...patch,
  }) as unknown as FeedItem

const mcp = (server: string): ToolAction => ({
  kind: 'mcp',
  server,
  tool: 'x',
  target: '',
  path: '',
})

const COMMAND: ToolAction = { kind: 'command', command: 'ls', description: '' }

const stepIn = (...upserts: FeedItem[]) => latestStep({ conversationId: 'c', upserts })

describe('latestStep (ADR 0253)', () => {
  it('Computer Use и показ - на экране, команда и другой сервер - мимо него', () => {
    expect(stepIn(tool(mcp('computer')))).toEqual({ isOnScreen: true, startedAt: 5 })
    expect(stepIn(tool(mcp('walkthrough')))).toEqual({ isOnScreen: true, startedAt: 5 })
    expect(stepIn(tool(mcp('browser-chrome')))).toEqual({ isOnScreen: false, startedAt: 5 })
    expect(stepIn(tool(COMMAND))).toEqual({ isOnScreen: false, startedAt: 5 })
  })

  it('последний из начатых; законченный вызов, список задач и шаг субагента - не шаг', () => {
    expect(stepIn(tool(COMMAND), tool(mcp('computer')))?.isOnScreen).toBe(true)
    expect(stepIn(tool(COMMAND, { status: 'done' }))).toBeNull()
    expect(stepIn(tool({ kind: 'todo' }))).toBeNull()
    expect(stepIn(tool(COMMAND, { parentToolUseId: 'agent' }))).toBeNull()
  })
})
