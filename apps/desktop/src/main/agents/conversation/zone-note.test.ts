import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { userTextOf } from '../../claude/feed/user-text'
import { codexUserText } from '../../codex/feed/codex-user-text'
import { zoneNote, isZoneNote, takeZoneNote, withoutZoneNote } from './zone-note'

const WINTER = new Date(Date.UTC(2026, 11, 28, 15))
const NOTE = zoneNote('Europe/Madrid', 'America/Costa_Rica', WINTER)

/** Компьютер переехал: пояс процесса и память о нём (machineTimeZone держит ответ секунду). */
const moveTo = (zone: string) => {
  vi.stubEnv('TZ', zone)
  vi.advanceTimersByTime(2000)
}

describe('time zone note', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: WINTER })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.useRealTimers()
  })

  it('names the new zone, its offset and the old one', () => {
    expect(NOTE).toContain('is now in Europe/Madrid (UTC+01:00 now)')
    expect(NOTE).toContain('it was in America/Costa_Rica before')
    expect(isZoneNote(NOTE)).toBe(true)
    expect(isZoneNote('Time zone: which one?')).toBe(false)
  })

  it('goes with the first message after the move, once', () => {
    moveTo('America/Costa_Rica')

    const session = {}

    expect(takeZoneNote(session)).toBe('')
    moveTo('Europe/Madrid')
    expect(takeZoneNote(session)).toContain('is now in Europe/Madrid')
    expect(takeZoneNote(session)).toBe('')
  })

  it('is not for a session started after the move: its briefing has the new zone', () => {
    moveTo('America/Costa_Rica')
    takeZoneNote({})
    moveTo('Europe/Madrid')
    expect(takeZoneNote({})).toBe('')
  })

  it('never shows in the words of the person read back from a journal', () => {
    expect(
      userTextOf([
        { type: 'text', text: 'When is it?' },
        { type: 'text', text: NOTE },
      ])?.text,
    ).toBe('When is it?')
    expect(
      codexUserText([
        { type: 'text', text: 'When is it?' },
        { type: 'text', text: NOTE },
      ]).text,
    ).toBe('When is it?')
    expect(withoutZoneNote(`When is it?\n\n${NOTE}`)).toBe('When is it?')
  })
})
