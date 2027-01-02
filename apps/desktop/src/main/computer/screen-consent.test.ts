import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ComputerError } from './computer-error'
import {
  ASK_FULL_MS,
  ASK_LEFT_MS,
  ASK_GUARD_MS,
  ASK_SILENT_MS,
  ASK_WAIT_MAX_MS,
  ASK_COUNTDOWN_MS,
} from './computer.constants'
import { LIVE_CLOCK } from './desk-clock'
import { ScreenConsent } from './screen-consent'

const STEP = { kind: 'intent', text: 'attach the December report to PROJ-214' } as const

/** Человек за компьютером: когда трогал мышь, смотрит ли видео, держит ли мышь на капсуле. */
const setup = () => {
  const person = {
    touchedAt: Date.now() - 1000,
    isWatching: false,
    isHovering: false,
    isKnown: true,
  }
  const calls = { asked: 0, changed: 0 }
  const consent = new ScreenConsent(
    {
      isNeeded: (key) => key !== 'showing',
      quietMs: () => (person.isKnown ? Date.now() - person.touchedAt : null),
      isWatching: () => Promise.resolve(person.isWatching),
      isHovered: () => person.isHovering,
      asked: () => {
        calls.asked += 1
      },
    },
    LIVE_CLOCK,
    () => {
      calls.changed += 1
    },
  )
  const abort = new AbortController()

  /** Просьба и чем кончилась: true - спросили и дали, false - спрашивать не надо, иначе отказ. */
  const ask = (key = 'a') => {
    const outcome: { value: boolean | ComputerError | null } = { value: null }

    consent.ask({ key, step: STEP }, abort.signal).then(
      (asked) => {
        outcome.value = asked
      },
      (error: ComputerError) => {
        outcome.value = error
      },
    )

    return outcome
  }

  return {
    consent,
    person,
    calls,
    abort,
    ask,
    touch: () => {
      person.touchedAt = Date.now()
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the screen is asked for (ADR 0322)', () => {
  it('waits for Start, and asks once until the work of the chat ends', async () => {
    const { consent, ask, calls, touch } = setup()
    const first = ask()

    await vi.advanceTimersByTimeAsync(2000)
    touch()
    await vi.advanceTimersByTimeAsync(1000)
    expect(first.value).toBeNull()
    expect(consent.permitOf('a')).toMatchObject({ step: STEP, startsAt: null, isCompact: false })
    expect(consent.permitOf('b')).toBeNull()

    consent.answer(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(first.value).toBe(true)
    expect(consent.permitOf('a')).toBeNull()

    const second = ask()

    await vi.advanceTimersByTimeAsync(0)
    expect(second.value).toBe(false)
    expect(calls.asked).toBe(1)

    consent.forget('a')
    ask()
    expect(consent.permitOf('a')).not.toBeNull()
  })

  it('Not now is a refusal that tells to go on without the screen; calls sent together do not ask again', async () => {
    const { consent, ask, calls } = setup()
    const first = ask()

    await vi.advanceTimersByTimeAsync(ASK_GUARD_MS)
    consent.answer(false)
    await vi.advanceTimersByTimeAsync(0)
    expect(first.value).toMatchObject({ code: 'declined' })
    expect((first.value as ComputerError).message).toMatch(/said not now.*without the screen/)

    const together = ask()

    await vi.advanceTimersByTimeAsync(0)
    expect(together.value).toMatchObject({ code: 'declined' })
    expect(calls.asked).toBe(1)

    // Человек передумал и сказал об этом в чате: просьба встаёт снова.
    await vi.advanceTimersByTimeAsync(6000)
    ask()
    expect(calls.asked).toBe(2)
  })

  it('nobody touches anything for ten seconds: it starts by itself', async () => {
    const { consent, ask } = setup()
    const asked = ask()

    await vi.advanceTimersByTimeAsync(500)

    const startsAt = consent.permitOf('a')?.startsAt ?? 0

    expect(startsAt - Date.now()).toBeGreaterThan(ASK_COUNTDOWN_MS - 500)

    await vi.advanceTimersByTimeAsync(ASK_COUNTDOWN_MS - 1000)
    expect(asked.value).toBeNull()

    await vi.advanceTimersByTimeAsync(1000)
    expect(asked.value).toBe(true)
  })

  it('a move of the mouse stops the count: the person is here, their word is waited for', async () => {
    const { consent, ask, touch } = setup()
    const asked = ask()

    await vi.advanceTimersByTimeAsync(7000)
    expect(consent.permitOf('a')?.startsAt).not.toBeNull()

    touch()
    await vi.advanceTimersByTimeAsync(ASK_COUNTDOWN_MS * 2)
    expect(asked.value).toBeNull()
    expect(consent.permitOf('a')).toMatchObject({ startsAt: null, isCompact: true })

    // Ушёл, так и не ответив: минута тишины - и отсчёт снова, в полной капсуле.
    await vi.advanceTimersByTimeAsync(ASK_LEFT_MS - ASK_COUNTDOWN_MS * 2 + 500)
    expect(consent.permitOf('a')).toMatchObject({ isCompact: false })
    expect(consent.permitOf('a')?.startsAt).not.toBeNull()

    await vi.advanceTimersByTimeAsync(ASK_COUNTDOWN_MS)
    expect(asked.value).toBe(true)
  })

  it('a video or a call counts as the person being there', async () => {
    const { consent, ask, person } = setup()

    person.isWatching = true

    const asked = ask()

    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked.value).toBeNull()
    expect(consent.permitOf('a')?.startsAt).toBeNull()

    person.isWatching = false
    await vi.advanceTimersByTimeAsync(4000)
    expect(asked.value).toBeNull()

    await vi.advanceTimersByTimeAsync(ASK_COUNTDOWN_MS)
    expect(asked.value).toBe(true)
  })

  it('the system does not tell about the mouse: it never starts by itself', async () => {
    const { ask, person } = setup()

    person.isKnown = false

    const asked = ask()

    await vi.advanceTimersByTimeAsync(ASK_WAIT_MAX_MS - 1000)
    expect(asked.value).toBeNull()
  })

  it('shrinks when it is not answered, but never under the mouse of the person', async () => {
    const { consent, ask, person, touch } = setup()

    ask()
    await vi.advanceTimersByTimeAsync(1000)
    touch()
    person.isHovering = true
    await vi.advanceTimersByTimeAsync(ASK_FULL_MS)
    expect(consent.permitOf('a')?.isCompact).toBe(false)

    person.isHovering = false
    await vi.advanceTimersByTimeAsync(500)
    expect(consent.permitOf('a')?.isCompact).toBe(true)
  })

  it('a press in the first half second, or right after it shrank, is not an answer', async () => {
    const { consent, ask, touch } = setup()
    const asked = ask()

    await vi.advanceTimersByTimeAsync(ASK_GUARD_MS - 100)
    consent.answer(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(asked.value).toBeNull()

    touch()

    while (!consent.permitOf('a')?.isCompact) await vi.advanceTimersByTimeAsync(50)

    consent.answer(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(asked.value).toBeNull()

    await vi.advanceTimersByTimeAsync(ASK_GUARD_MS)
    consent.answer(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(asked.value).toBe(true)
  })

  it('a person who works on and never answers: not now', async () => {
    const { ask, touch } = setup()
    const asked = ask()

    for (let passed = 0; passed <= ASK_WAIT_MAX_MS; passed += 5000) {
      touch()
      await vi.advanceTimersByTimeAsync(5000)
    }

    expect(asked.value).toMatchObject({ code: 'declined' })
    expect((asked.value as ComputerError).message).toMatch(/did not say/)
  })

  it('is silent when nobody has been at the computer for a while', async () => {
    const { ask, calls, person } = setup()

    person.touchedAt = Date.now() - ASK_SILENT_MS
    ask()
    await vi.advanceTimersByTimeAsync(0)

    expect(calls.asked).toBe(0)
  })

  it('a showing in a call needs no question; a cancelled call takes its question away', async () => {
    const { consent, ask, abort } = setup()
    const showing = ask('showing')

    await vi.advanceTimersByTimeAsync(0)
    expect(showing.value).toBe(false)

    const asked = ask()

    abort.abort()
    await vi.advanceTimersByTimeAsync(0)
    expect(asked.value).toMatchObject({ code: 'cancelled' })
    expect(consent.permitOf('a')).toBeNull()
  })
})
