import { it, expect, describe } from 'vitest'

import type { Conversation } from '@shared/conversation'

import { placeholderKey } from './Composer.utils'

const conversation = (change: Partial<Conversation>) =>
  ({ status: 'idle', pending: null, permissionMode: 'default', ...change }) as Conversation

describe('подсказка в пустом поле', () => {
  it('посреди хода: Claude прочтёт на следующем шаге, агент ACP - после хода', () => {
    const running = conversation({ status: 'running' })

    expect(placeholderKey(running, true)).toBe('agentPanel.composer.placeholderRunning')
    expect(placeholderKey(running, false)).toBe('agentPanel.composer.placeholderQueued')
  })

  it('без хода - обычная, вопрос важнее хода', () => {
    expect(placeholderKey(conversation({}), false)).toBe('agentPanel.composer.placeholder')
    expect(placeholderKey(null, true)).toBe('agentPanel.composer.placeholder')
    expect(
      placeholderKey(
        conversation({ status: 'waiting', pending: {} as Conversation['pending'] }),
        false,
      ),
    ).toBe('agentPanel.composer.placeholderWaiting')
  })
})
