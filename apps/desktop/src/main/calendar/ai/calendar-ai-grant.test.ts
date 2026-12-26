import { it, expect, describe } from 'vitest'

import type { AiSource } from '../calendar-sync'
import { screenGrant, browserGrant, isScreenWorthy } from './calendar-ai-grant'

const outlook: Extract<AiSource, { kind: 'ai-browser' }> = {
  id: 'work',
  name: 'Work',
  color: 0,
  visible: true,
  inOverlaps: true,
  kind: 'ai-browser',
  connectorId: 'b',
  profile: 'Work',
  url: 'https://outlook.office.com/calendar/view/week',
  instructions: '',
  timeZone: null,
  allowClicks: false,
  signIn: 'entry-1',
  screen: null,
  weeksAhead: 1,
  ai: [{ provider: 'claude', model: '', effort: '' }],
}

const entry = {
  id: 'entry-1',
  title: 'Work Microsoft',
  urls: ['https://login.microsoftonline.com', 'outlook.office.com'],
  hasTotp: true,
}

describe('calendar AI grant (ADR 0177)', () => {
  it('reads without typing and stays on the calendar site when there is no sign-in', () => {
    const grant = browserGrant({ ...outlook, signIn: null }, 'browser-chrome', null)

    expect(grant.tools.get('browser-chrome')).not.toContain('type')
    expect(grant.tools.get('browser-chrome')).not.toContain('click')
    expect(grant.pin).toEqual({
      browserProfile: 'Work',
      hosts: ['outlook.office.com'],
      signIn: null,
    })
  })

  it('a sign-in adds typing, clicks and the sign-in sites, pinned to its one entry', () => {
    const typed = () => undefined
    const grant = browserGrant(outlook, 'browser-chrome', {
      entry,
      pin: { who: 'Calendar · Work', typed },
    })
    const tools = grant.tools.get('browser-chrome') ?? []

    expect(tools).toEqual(expect.arrayContaining(['type', 'click', 'press']))
    expect(tools).not.toEqual(expect.arrayContaining(['fill', 'evaluate', 'upload', 'take']))
    expect(grant.pin.hosts).toEqual(['outlook.office.com', 'login.microsoftonline.com'])
    expect(grant.pin.signIn).toEqual({ entries: ['entry-1'], who: 'Calendar · Work', typed })
  })

  it('the screen gets Computer reading tools without typing; only real failures go to it', () => {
    expect(screenGrant('computer').tools.get('computer')).not.toContain('type')
    expect(isScreenWorthy('login-required')).toBe(true)
    expect(isScreenWorthy('sign-in-failed')).toBe(true)
    expect(isScreenWorthy('cancelled')).toBe(false)
    expect(isScreenWorthy('provider-missing')).toBe(false)
  })
})
