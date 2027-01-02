import { it, expect, describe } from 'vitest'

import { isDisplayHeld } from './person-watch'

/** Строки настоящего `pmset -g assertions` (macOS 27.3), имена и номера - свои. */
const line = (pid: number, program: string, kind: string, name: string) =>
  `   pid ${pid}(${program}): [0x0000003700018011] 07:05:44 ${kind} named: "${name}"  `

const HEAD = [
  'Assertion status system-wide:',
  '   PreventUserIdleDisplaySleep    1',
  'Listed by owning process:',
]

const held = (...lines: string[]) => isDisplayHeld([...HEAD, ...lines].join('\n'), 42)

describe('whether the person watches a video or talks in a call', () => {
  it('a player, a browser with a video and a call keep the display on', () => {
    expect(held(line(1209, 'Google Chrome', 'NoDisplaySleepAssertion', 'Video Wake Lock'))).toBe(
      true,
    )
    expect(held(line(800, 'zoom.us', 'PreventUserIdleDisplaySleep', 'zoom'))).toBe(true)
  })

  it('music, an open connection and the system itself do not', () => {
    expect(
      held(
        line(1209, 'Google Chrome', 'NoIdleSleepAssertion', 'WebRTC has active PeerConnections'),
        line(571, 'coreaudiod', 'PreventUserIdleSystemSleep', 'com.apple.audio'),
        line(415, 'WindowServer', 'UserIsActive', 'com.apple.iohideventsystem'),
      ),
    ).toBe(false)
  })

  it('the IDE itself and tools that keep the Mac awake say nothing about the person', () => {
    expect(
      held(
        line(42, 'Agentic Workstation', 'NoDisplaySleepAssertion', 'Electron'),
        line(77, 'caffeinate', 'PreventUserIdleDisplaySleep', 'caffeinate command-line tool'),
      ),
    ).toBe(false)
  })
})
