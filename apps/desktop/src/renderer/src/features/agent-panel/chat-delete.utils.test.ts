import { it, expect, describe } from 'vitest'

import { leavesProjectEmpty } from './chat-delete.utils'

const tabs = [
  { id: 'a', projectPath: '/p', sessionId: 's1' },
  { id: 'b', projectPath: '/q', sessionId: 's2' },
]

describe('leavesProjectEmpty', () => {
  it('последняя вкладка проекта - и вкладкой, и прошлым разговором, открытым на ней', () => {
    expect(leavesProjectEmpty(tabs, '/p', { kind: 'tab', conversationId: 'a', title: '' })).toBe(
      true,
    )
    expect(leavesProjectEmpty(tabs, '/p', { kind: 'history', sessionId: 's1', title: '' })).toBe(
      true,
    )
  })

  it('рядом осталась вкладка, разговор не открыт, закрытая вкладка - проект не пустеет', () => {
    const two = [...tabs, { id: 'c', projectPath: '/p', sessionId: 's3' }]

    expect(leavesProjectEmpty(two, '/p', { kind: 'tab', conversationId: 'a', title: '' })).toBe(
      false,
    )
    expect(leavesProjectEmpty(tabs, '/p', { kind: 'history', sessionId: 's9', title: '' })).toBe(
      false,
    )
    expect(leavesProjectEmpty(tabs, '/p', { kind: 'closed', closedId: 'x', title: '' })).toBe(false)
  })

  it('у проекта и так нет вкладок - пустеть нечему', () => {
    expect(leavesProjectEmpty(tabs, '/r', { kind: 'history', sessionId: 's1', title: '' })).toBe(
      false,
    )
  })
})
