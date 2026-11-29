import { it, vi, expect, describe } from 'vitest'

import type { DialPorts } from './walkthrough-dial'
import { dialWalkthrough } from './walkthrough-dial'

const IDLE: ReturnType<DialPorts['voice']> = { capability: { available: true }, call: null }

const callIn = (conversationId: string, screen: 'ready' | null) =>
  ({ capability: { available: true }, call: { conversationId, screen } }) as ReturnType<
    DialPorts['voice']
  >

const ports = (over: Partial<DialPorts> = {}): DialPorts => ({
  ownerOf: () => ({ provider: 'claude', projectPath: '/p' }),
  isReady: () => true,
  voice: () => IDLE,
  microphone: () => Promise.resolve(true),
  start: vi.fn(() => Promise.resolve({ ok: true as const, call: {} as never })),
  ...over,
})

describe('dialWalkthrough', () => {
  it('starts the call in this chat of the panel and says the call is on', async () => {
    const dial = ports()

    await expect(dialWalkthrough('c1', dial)).resolves.toContain(
      'The voice call with the screen is on',
    )
    expect(dial.start).toHaveBeenCalledWith({
      provider: 'claude',
      projectPath: '/p',
      conversationId: 'c1',
    })
  })

  it('keeps a call with the screen already going in this chat', async () => {
    const dial = ports({ voice: () => callIn('c1', 'ready') })

    await expect(dialWalkthrough('c1', dial)).resolves.toContain('is on in this chat')
    expect(dial.start).not.toHaveBeenCalled()
  })

  it('a call without the screen in this chat is not taken for another call', async () => {
    const dial = ports({ voice: () => callIn('c1', null) })

    await expect(dialWalkthrough('c1', dial)).resolves.toContain('without the screen')
    expect(dial.start).not.toHaveBeenCalled()
  })

  // Голос выключен - отказ сразу, без окна macOS о микрофоне.
  it('asks for the microphone only when a call can start', async () => {
    const microphone = vi.fn(() => Promise.resolve(true))
    const off = ports({
      microphone,
      voice: () => ({ capability: { available: false, reason: 'off' }, call: null }),
    })

    await expect(dialWalkthrough('c1', off)).resolves.toContain('Voice mode is off')
    await expect(
      dialWalkthrough('c1', ports({ microphone, voice: () => callIn('c2', 'ready') })),
    ).resolves.toContain('Another voice call')
    expect(microphone).not.toHaveBeenCalled()
  })

  it('refuses in words: no chat of the panel, not ready, no microphone, voice off', async () => {
    await expect(dialWalkthrough('run', ports({ ownerOf: () => null }))).resolves.toContain(
      'not a chat the user sees',
    )
    await expect(dialWalkthrough('c1', ports({ isReady: () => false }))).resolves.toContain(
      'Walkthrough is not ready in this project',
    )
    await expect(
      dialWalkthrough('c1', ports({ microphone: () => Promise.resolve(false) })),
    ).resolves.toContain('did not give Agentic Workstation the microphone')
    await expect(
      dialWalkthrough('c1', ports({ start: () => Promise.resolve({ ok: false, reason: 'off' }) })),
    ).resolves.toContain('Voice mode is off')
  })
})
