import { it, expect, describe } from 'vitest'

import type { PendingRequest } from '@shared/conversation'

import type { TabCall } from './panel.types'
import { isAskingCall, settledCalls, isCallSettled } from './tab-calls.utils'

const QUESTION: PendingRequest = { kind: 'plan', requestId: 'r1', toolUseId: 't1', plan: 'Plan' }

const call = (over: Partial<TabCall> = {}): TabCall => ({
  reason: 'limit',
  tone: 'attention',
  at: 100,
  provider: 'claude',
  asking: false,
  ...over,
})

describe('isAskingCall', () => {
  it('is a question only while the conversation really waits on one', () => {
    expect(isAskingCall('permission', { pending: QUESTION })).toBe(true)
    // Codex зовёт планом в конце хода, без вопроса в состоянии: такой зов ждёт нового хода.
    expect(isAskingCall('plan', { pending: null })).toBe(false)
    expect(isAskingCall('limit', { pending: QUESTION })).toBe(false)
    expect(isAskingCall('question', undefined)).toBe(false)
  })
})

describe('isCallSettled', () => {
  it('settles a limit once a new turn starts after it (another account, the reset)', () => {
    expect(isCallSettled(call(), { turnStartedAt: null, pending: null })).toBe(false)
    expect(isCallSettled(call(), { turnStartedAt: 90, pending: null })).toBe(false)
    expect(isCallSettled(call(), { turnStartedAt: 150, pending: null })).toBe(true)
  })

  it('settles a question once it is answered, even in the same turn', () => {
    const asked = call({ reason: 'permission', asking: true })

    expect(isCallSettled(asked, { turnStartedAt: 90, pending: QUESTION })).toBe(false)
    expect(isCallSettled(asked, { turnStartedAt: 90, pending: null })).toBe(true)
  })
})

describe('settledCalls', () => {
  it('drops closed tabs and moved-on chats of this panel only', () => {
    const calls = {
      closed: call(),
      waiting: call({ reason: 'error', tone: 'danger' }),
      resumed: call(),
      other: call({ provider: 'codex' }),
    }
    const conversations = [
      { id: 'waiting', turnStartedAt: null, pending: null },
      { id: 'resumed', turnStartedAt: 200, pending: null },
    ]

    expect(settledCalls(calls, 'claude', conversations)).toEqual(['closed', 'resumed'])
  })
})
