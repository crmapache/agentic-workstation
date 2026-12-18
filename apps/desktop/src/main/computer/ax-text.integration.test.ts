import { it, expect, describe } from 'vitest'

import { macFocusedText, macConversation } from './ax-text'

const isMac = process.platform === 'darwin'

// Настоящая доступность macOS через koffi, только чтение (ADR 0240): новые вызовы (CFEqual, обход
// детей, AXSize) грузятся и отвечают тем, что обещают типы, - или null, если разрешения нет.
describe.skipIf(!isMac)('mac screen text, read side', () => {
  it('поле с фокусом - вид, текст и приложение или null', () => {
    const field = macFocusedText()

    if (field) {
      expect(['area', 'line', 'secure', 'other']).toContain(field.kind)
      expect(field.text === null || typeof field.text === 'string').toBe(true)
      expect(typeof field.app).toBe('string')
    } else {
      expect(field).toBeNull()
    }
  })

  it('переписка вокруг поля - строки или null, и быстро', () => {
    const started = Date.now()
    const lines = macConversation()

    expect(lines === null || lines.every((line) => typeof line === 'string' && line !== '')).toBe(
      true,
    )
    expect(Date.now() - started).toBeLessThan(2000)
  })
})
