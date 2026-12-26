import { it, expect, describe } from 'vitest'

import type { AiSource } from '../calendar-sync'
import { calendarBrief } from './calendar-ai-brief'

const NOW = new Date(2026, 10, 23, 9).getTime()
const WINDOW = { from: new Date(2026, 10, 23).getTime(), to: new Date(2026, 10, 30).getTime() }

const outlook: AiSource = {
  id: 'work',
  name: 'Work',
  color: 0,
  visible: true,
  inOverlaps: true,
  kind: 'ai-browser',
  connectorId: 'b',
  profile: 'Work',
  url: 'https://outlook.office.com/calendar/view/week',
  instructions: 'Pick the account max@client.example if Outlook asks which one.',
  timeZone: null,
  allowClicks: true,
  signIn: 'entry-1',
  screen: { connectorId: 'c', app: 'JetKVM' },
  weeksAhead: 1,
  ai: [{ provider: 'claude', model: '', effort: '' }],
}

const brief = (way: Parameters<typeof calendarBrief>[1]) =>
  calendarBrief(outlook, way, WINDOW, NOW, 'America/Costa_Rica')

describe('calendar AI brief (ADR 0177)', () => {
  it('signs in only by vault reference and keeps the rules after the user instructions', () => {
    const text = brief({
      kind: 'browser',
      signIn: { id: 'entry-1', title: 'Work Microsoft', hasTotp: true },
    })

    expect(text).toContain('{ "entry": "entry-1", "field": "password" }')
    expect(text).toContain('{ "entry": "entry-1", "field": "totp" }')
    expect(text).toContain('sign_in_failed')
    expect(text).not.toContain('login_required')
    expect(text.indexOf(outlook.instructions)).toBeLessThan(text.indexOf('Rules ('))
    expect(text.indexOf('How to work')).toBeLessThan(text.indexOf(outlook.instructions))
  })

  it('without a sign-in it stops on the sign-in page and never types', () => {
    const text = brief({ kind: 'browser', signIn: null })

    expect(text).toContain('"login_required"')
    expect(text).toContain('and never type')
    expect(text).not.toContain('"field"')
  })

  it('the screen fallback works inside the KVM window and keeps the same instructions', () => {
    const text = brief({ kind: 'screen', app: 'JetKVM', fallback: true })

    expect(text).toContain('"JetKVM"')
    expect(text).toContain('KVM viewer')
    expect(text).toContain(outlook.instructions)
    expect(text).not.toContain('"secret"')
  })
})
