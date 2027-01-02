import { it, expect, describe } from 'vitest'

import { FrontReturn } from './front-window'
import type { FrontWindow } from './front-window'
import { createWindowsFront } from './win-front'

const setup = (isWanted = true) => {
  const log: string[] = []
  const state = { front: 'ide' as string | null }
  const front = new FrontReturn((): FrontWindow | null => {
    const { front: name } = state

    return (name && {
      isOwn: name === 'ide',
      bringBack: () => log.push(`back ${name}`) > 0,
      release: () => log.push(`release ${name}`),
    }) as FrontWindow | null
  })

  front.ports = { isWanted: () => isWanted, raiseIde: () => log.push('raise ide') }

  return { front, state, log }
}

describe('the window of the person comes back (ADR 0322)', () => {
  it('the one that was in front when the AI took the screen, once', () => {
    const { front, state, log } = setup()

    state.front = 'whatsapp'
    front.enter('a')
    state.front = 'chrome'
    front.enter('a')
    front.leave('a', false)
    front.leave('a', false)

    expect(log).toEqual(['back whatsapp', 'release whatsapp'])
    expect(front.takeOutside('a')).toBe(true)
    expect(front.takeOutside('a')).toBe(false)
  })

  it('the IDE raises itself, and its chat is returned to at the end of the work', () => {
    const { front, log } = setup()

    front.enter('a')
    front.leave('a', false)

    expect(log).toContain('raise ide')
    expect(front.takeOutside('a')).toBe(false)
  })

  it('stays where it is when the person already works, or has turned the return off', () => {
    const busy = setup()
    const off = setup(false)

    for (const [{ front, state }, isBusy] of [
      [busy, true],
      [off, false],
    ] as const) {
      state.front = 'whatsapp'
      front.enter('a')
      front.leave('a', isBusy)
    }

    expect(busy.log).toEqual(['release whatsapp'])
    expect(off.log).toEqual(['release whatsapp'])
  })

  it('follows the person to the window they moved to in the middle of the work', () => {
    const { front, state, log } = setup()

    state.front = 'whatsapp'
    front.enter('a')
    state.front = 'notes'
    front.moved('a')
    front.leave('a', false)

    expect(log).toContain('back notes')
    expect(log).not.toContain('back whatsapp')
  })

  it('no window in front: nothing to bring back', () => {
    const { front, state, log } = setup()

    state.front = null
    front.enter('a')
    front.leave('a', false)

    expect(log).toEqual([])
    expect(front.takeOutside('a')).toBe(false)
  })
})

describe('the window in front on Windows', () => {
  const machine = (allows: boolean) => {
    const state = { front: 10, sent: 0 }
    const front = createWindowsFront(
      () => ({
        foreground: () => state.front,
        pid: (window) => (window === 7 ? 42 : 500),
        setForeground: (window) => {
          // Система отдаёт передний план только тому, чей ввод был последним.
          if (allows && state.sent > 0) state.front = window
        },
        send: () => {
          state.sent += 1
        },
      }),
      42,
    )

    return { state, front }
  }

  it('comes back after an empty mouse event of the IDE; already in front - nothing is sent', () => {
    const { state, front } = machine(true)
    const window = front()

    expect(window?.isOwn).toBe(false)
    expect(window?.bringBack()).toBe(true)
    expect(state.sent).toBe(0)

    state.front = 20
    expect(window?.bringBack()).toBe(true)
    expect(state).toEqual({ front: 10, sent: 1 })
  })

  it('knows the IDE by its process, the desktop with no window, and a refusal of the system', () => {
    const { state, front } = machine(false)

    state.front = 7
    expect(front()?.isOwn).toBe(true)

    state.front = 0
    expect(front()).toBeNull()

    state.front = 10

    const window = front()

    state.front = 20
    expect(window?.bringBack()).toBe(false)
  })
})
