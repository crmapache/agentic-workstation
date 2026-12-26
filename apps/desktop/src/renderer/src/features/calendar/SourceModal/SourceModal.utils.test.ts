import { it, expect, describe } from 'vitest'

import { IDLE_SYNC } from '@shared/calendar'
import type { CalendarSourceView } from '@shared/calendar'

import { formOf, draftOf, problemOf } from './SourceModal.utils'

const outlook: CalendarSourceView = {
  id: 'work',
  name: 'Work Outlook',
  color: 2,
  visible: true,
  inOverlaps: true,
  kind: 'ai-browser',
  connectorId: 'b',
  profile: 'Work',
  url: 'https://outlook.office.com/calendar/view/week',
  instructions: 'Pick max@client.example.',
  timeZone: null,
  allowClicks: true,
  signIn: 'entry-1',
  screen: { connectorId: 'c', app: 'JetKVM' },
  weeksAhead: 2,
  ai: [{ provider: 'claude', model: '', effort: '' }],
  sync: IDLE_SYNC,
}

describe('SourceModal form (ADR 0177)', () => {
  it('keeps instructions, the Vault sign-in and the screen fallback through the form', () => {
    const draft = draftOf(formOf(outlook, 0), outlook.id)

    expect(draft).toMatchObject({
      instructions: 'Pick max@client.example.',
      timeZone: null,
      signIn: 'entry-1',
      screen: { connectorId: 'c', app: 'JetKVM' },
    })
  })

  it('without a sign-in or a screen the draft says so, not an empty entry', () => {
    const form = { ...formOf(outlook, 0), signIn: '', screenOn: false }

    expect(draftOf(form, outlook.id)).toMatchObject({ signIn: null, screen: null })
  })

  it('a turned-on screen fallback needs its Computer connector and its app', () => {
    const form = formOf(outlook, 0)

    expect(problemOf(form, true)).toBeNull()
    expect(problemOf({ ...form, screenConnectorId: '' }, true)).toBe('connector')
    expect(problemOf({ ...form, screenApp: ' ' }, true)).toBe('app')
    expect(problemOf({ ...form, screenOn: false, screenApp: '' }, true)).toBeNull()
  })
})
