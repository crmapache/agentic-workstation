import { it, expect, describe } from 'vitest'

import type { Conversation, PendingRequest } from '@shared/conversation'

import { isSameAsk, capsuleAskOf } from './computer-ask'

const waiting = (pending: PendingRequest): Pick<Conversation, 'status' | 'pending'> => ({
  status: 'waiting',
  pending,
})

const question = (header: string, text: string): PendingRequest => ({
  kind: 'question',
  requestId: 'r1',
  toolUseId: 't1',
  questions: [{ question: text, header, options: [], multiSelect: false }],
})

describe('capsuleAskOf (ADR 0159)', () => {
  it('a question shows its short label, or the question itself without one', () => {
    expect(capsuleAskOf(waiting(question('VPN', 'Did you connect?')), 5)).toEqual({
      kind: 'question',
      text: 'VPN',
      at: 5,
    })
    expect(capsuleAskOf(waiting(question(' ', ' Did you connect? ')), 5)?.text).toBe(
      'Did you connect?',
    )
  })

  it('a permission names what to allow; a plan has no text', () => {
    const permission = {
      kind: 'permission',
      requestId: 'r1',
      toolUseId: 't1',
      toolName: 'mcp__computer__click',
      input: {},
      description: '',
      reason: '',
      alwaysKind: null,
      mode: 'default',
    } as unknown as PendingRequest

    expect(capsuleAskOf(waiting(permission), 1)).toEqual({
      kind: 'permission',
      text: 'mcp__computer__click',
      at: 1,
    })
    expect(
      capsuleAskOf(waiting({ kind: 'plan', requestId: 'r', toolUseId: 't', plan: '# Plan' }), 1),
    ).toEqual({ kind: 'plan', text: '', at: 1 })
  })

  it('a chat that runs or rests asks nothing', () => {
    expect(capsuleAskOf({ status: 'running', pending: question('VPN', 'Q') }, 1)).toBeNull()
    expect(capsuleAskOf({ status: 'waiting', pending: null }, 1)).toBeNull()
  })

  it('the same question at another moment is the same', () => {
    const a = { kind: 'question', text: 'VPN', at: 1 } as const

    expect(isSameAsk(a, { ...a, at: 2 })).toBe(true)
    expect(isSameAsk(a, { ...a, text: 'Jira' })).toBe(false)
    expect(isSameAsk(a, null)).toBe(false)
    expect(isSameAsk(null, null)).toBe(true)
  })
})
