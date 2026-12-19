import { it, expect, describe } from 'vitest'

import type { VoiceCallView } from '@shared/voice'

import { capsuleOf, capsuleOwnerOf, endsScreenWork } from './computer-call'

const WORKING = {
  state: 'working',
  activity: { kind: 'intent', text: 'Opening Settings' },
  ask: null,
} as const

const ASKING = {
  state: 'ready',
  activity: null,
  ask: { kind: 'question', text: 'VPN', at: 1 },
} as const

const call = (patch: Partial<VoiceCallView> = {}) =>
  ({
    id: 'call1',
    conversationId: 'c1',
    origin: 'desktop',
    state: 'listening',
    muted: false,
    ...patch,
  }) as VoiceCallView

describe('capsuleOf (ADR 0150)', () => {
  it('is the Computer Use capsule with Stop when no call goes on', () => {
    expect(capsuleOf({ view: WORKING, holding: 'c1' }, null, false)).toEqual({
      ...WORKING,
      call: null,
    })
    expect(capsuleOf({ view: null, holding: null }, null, true)).toBeNull()
  })

  it('gives the capsule the call buttons while the chat of the call holds the computer', () => {
    expect(capsuleOf({ view: WORKING, holding: 'c1' }, call({ muted: true }), false)).toEqual({
      ...WORKING,
      call: { state: 'listening', muted: true },
    })
  })

  it('stays with the remote of a screen call even when the AI does not hold the computer', () => {
    expect(capsuleOf({ view: null, holding: null }, call({ state: 'speaking' }), true)).toEqual({
      state: 'ready',
      activity: null,
      ask: null,
      call: { state: 'speaking', muted: false },
    })
    expect(capsuleOf({ view: null, holding: null }, call(), false)).toBeNull()
  })

  it('shows the pause of the call over what the AI was doing', () => {
    expect(capsuleOf({ view: WORKING, holding: 'c1' }, call({ state: 'paused' }), true)).toEqual({
      state: 'paused',
      activity: null,
      ask: null,
      call: { state: 'paused', muted: false },
    })
  })

  it('keeps the question to the person in the capsule of a call, paused too (ADR 0159)', () => {
    expect(capsuleOf({ view: ASKING, holding: 'c1' }, call({ state: 'paused' }), true)).toEqual({
      state: 'paused',
      activity: null,
      ask: ASKING.ask,
      call: { state: 'paused', muted: false },
    })
  })

  it('keeps a vault question in the capsule of a call (ADR 0173)', () => {
    const secret = { text: 'CMA · password', remember: false, at: 1 }

    expect(capsuleOf({ view: { ...WORKING, secret }, holding: 'c1' }, call(), false)).toMatchObject(
      {
        secret,
        call: { state: 'listening', muted: false },
      },
    )
    expect(capsuleOf({ view: WORKING, holding: 'c1' }, call(), false)).not.toHaveProperty('secret')
  })

  it('is the capsule of the call while another chat thinks without the screen (ADR 0253)', () => {
    expect(capsuleOf({ view: null, holding: 'c2' }, call(), true)).toMatchObject({
      state: 'ready',
      call: { state: 'listening', muted: false },
    })
  })

  it('leaves the capsule to another chat that holds the computer, and to a call from the phone', () => {
    expect(capsuleOf({ view: WORKING, holding: 'c2' }, call(), true)).toEqual({
      ...WORKING,
      call: null,
    })
    expect(capsuleOf({ view: WORKING, holding: 'c1' }, call({ origin: 'phone' }), true)).toEqual({
      ...WORKING,
      call: null,
    })
  })
})

describe('capsuleOwnerOf (ADR 0253)', () => {
  const owners = {
    ofChat: (id: string) =>
      id === 'c1' ? { provider: 'codex' as const, projectPath: '/work/roas-radar' } : null,
    project: (path: string) => ({ name: path.slice('/work/'.length), home: false }),
  }
  const site = { provider: 'claude', projectPath: '/work/site' } as const

  it('names who took the screen, and the chat of the call when nobody did', () => {
    expect(capsuleOwnerOf({ view: WORKING, owner: site }, call(), owners)).toEqual({
      provider: 'claude',
      project: { name: 'site', home: false },
    })
    expect(capsuleOwnerOf({ view: null, owner: site }, call(), owners)).toEqual({
      provider: 'codex',
      project: { name: 'roas-radar', home: false },
    })
  })

  it('says nothing about a call outside any project', () => {
    const outside = { provider: null, projectPath: '' }

    expect(capsuleOwnerOf({ view: WORKING, owner: outside }, null, owners)).toBeNull()
  })
})

describe('endsScreenWork (ADR 0150)', () => {
  it('stops the work on the screen when the call ends during a showing or while the AI acts', () => {
    expect(endsScreenWork(call({ screen: 'showing' }), 'hangup', null)).toBe(true)
    expect(endsScreenWork(call({ screen: 'ready' }), 'silence', 'c1')).toBe(true)
  })

  it('leaves other work of the chat alone, and has nothing to stop when the IDE quits', () => {
    expect(endsScreenWork(call({ screen: 'ready' }), 'hangup', null)).toBe(false)
    expect(endsScreenWork(call({ screen: 'ready' }), 'hangup', 'c2')).toBe(false)
    expect(endsScreenWork(call({ screen: 'showing' }), 'shutdown', 'c1')).toBe(false)
    expect(endsScreenWork(call({ screen: 'showing' }), 'conversationGone', 'c1')).toBe(false)
    expect(endsScreenWork(call({ origin: 'phone' }), 'hangup', 'c1')).toBe(false)
  })

  it('does not take a broken line for the person hanging up', () => {
    expect(endsScreenWork(call({ screen: 'showing' }), 'deepgram', 'c1')).toBe(false)
    expect(endsScreenWork(call({ screen: 'showing' }), 'keyRejected', 'c1')).toBe(false)
    expect(endsScreenWork(call({ screen: 'showing' }), 'lostLine', 'c1')).toBe(false)
  })
})
