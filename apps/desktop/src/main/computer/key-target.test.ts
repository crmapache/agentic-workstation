import { it, expect, describe } from 'vitest'

import { fieldOf, isAsSafe } from './key-target'

const MIRRORING = { pid: 50, id: 'com.apple.ScreenContinuity', name: 'iPhone Mirroring' }

describe('what the focused field does with typed text', () => {
  it('trusts accessibility where it sees a field', () => {
    expect(fieldOf('secure', null, MIRRORING)).toBe('hides')
    // Терминал с безопасным вводом держит Secure Input и у открытой строки - она видна.
    expect(fieldOf('text', MIRRORING.pid, MIRRORING)).toBe('shows')
  })

  it('where accessibility sees no field, the app holding Secure Event Input has a password field', () => {
    expect(fieldOf('other', MIRRORING.pid, MIRRORING)).toBe('hides')
    // Secure Input держит другое приложение (окно пароля сзади) - про это поле ничего не сказано.
    expect(fieldOf('other', 77, MIRRORING)).toBe('unknown')
    expect(fieldOf('other', null, MIRRORING)).toBe('unknown')
    expect(fieldOf('other', MIRRORING.pid, null)).toBe('unknown')
  })

  it('a field may only get safer while the person answers', () => {
    expect(isAsSafe('hides', 'hides')).toBe(true)
    expect(isAsSafe('hides', 'unknown')).toBe(true)
    expect(isAsSafe('unknown', 'hides')).toBe(false)
    expect(isAsSafe('shows', 'unknown')).toBe(false)
    expect(isAsSafe('unknown', 'shows')).toBe(true)
  })
})
