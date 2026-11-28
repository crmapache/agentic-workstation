import { it, expect, describe } from 'vitest'

import type { AgentPanelState, ConversationOptions } from '@shared/conversation'
import type { ProviderInfo } from '@shared/providers'

import type { ConversationsPort } from '../remote/bridge/bridge-ports'
import { effortFor, lendEffort } from './call-effort'

/** Панель понарошку: один разговор, его уровень и что панель просили поменять. */
const panel = (effort: string | null, efforts: string[] = ['low', 'medium', 'high', 'xhigh']) => {
  const asked: ConversationOptions[] = []
  const conversation = { id: 'c1', model: null, effort }
  const port = {
    info: () => ({ efforts, models: [] }) as unknown as ProviderInfo,
    getState: () => ({ conversations: [conversation] }) as unknown as AgentPanelState,
    setOptions: (_id: string, options: ConversationOptions) => {
      asked.push(options)
      if (options.effort !== undefined) conversation.effort = options.effort
    },
  } as unknown as ConversationsPort

  return { port, asked, conversation }
}

describe('reasoning level during a walkthrough (ADR 0138)', () => {
  it('takes the level the model knows, or the nearest one, weaker first', () => {
    expect(effortFor('medium', ['low', 'medium', 'high'])).toBe('medium')
    expect(effortFor('medium', ['low', 'high'])).toBe('low')
    expect(effortFor('low', ['minimal', 'high'])).toBe('minimal')
    expect(effortFor('medium', [])).toBeNull()
  })

  it('lends the level for the show and gives the chat its own back', () => {
    const { port, asked, conversation } = panel('xhigh')
    const restore = lendEffort(port, 'c1', 'medium')

    expect(conversation.effort).toBe('medium')
    restore()
    expect(conversation.effort).toBe('xhigh')
    expect(asked).toEqual([{ effort: 'medium' }, { effort: 'xhigh' }])
  })

  it('keeps what the person picked during the show', () => {
    const { port, asked, conversation } = panel('xhigh')
    const restore = lendEffort(port, 'c1', 'medium')

    conversation.effort = 'high'
    restore()

    expect(conversation.effort).toBe('high')
    expect(asked).toEqual([{ effort: 'medium' }])
  })

  it('leaves the chat alone when asked to, or when the level is already there', () => {
    const same = panel('medium')

    lendEffort(same.port, 'c1', 'medium')()
    lendEffort(same.port, 'c1', 'chat')()
    lendEffort(same.port, 'gone', 'low')()

    expect(same.asked).toEqual([])
  })
})
