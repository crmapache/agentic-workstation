import { it, vi, expect, describe } from 'vitest'

import type { VoiceCall } from '../voice/call/voice-call'
import { walkthroughCallOf } from './walkthrough-call'

/**
 * Звонок с видом, который тест меняет на ходу, как настоящий меняет пауза и микрофон. Вид - свежая
 * копия на каждое чтение, как у VoiceCall.view: обёртка, запомнившая вид, застыла бы.
 */
const callWith = (view: { id: string; state: string; muted: boolean }) => {
  const end = vi.fn()
  const call = {
    get view() {
      return { ...view }
    },
    show: {},
    live: () => Promise.resolve(),
    end,
  } as unknown as VoiceCall

  return { call, end }
}

describe('звонок для показа', () => {
  it('не слышит человека на паузе и с выключенным микрофоном, пауза - только пауза', () => {
    const view = { id: 'v1', state: 'listening', muted: false }
    const shown = walkthroughCallOf(callWith(view).call)

    expect([shown.deaf(), shown.paused()]).toEqual([false, false])

    view.muted = true
    expect([shown.deaf(), shown.paused()]).toEqual([true, false])

    view.muted = false
    view.state = 'paused'
    expect([shown.deaf(), shown.paused()]).toEqual([true, true])
  })

  it('id - звонка, трубка кладётся как hangup', () => {
    const { call, end } = callWith({ id: 'v7', state: 'listening', muted: false })
    const shown = walkthroughCallOf(call)

    shown.hangUp()

    expect(shown.id).toBe('v7')
    expect(end).toHaveBeenCalledWith('hangup')
  })
})
