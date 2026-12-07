import { it, expect, describe } from 'vitest'

import { isDeleteKey } from './HistoryScreen.utils'

const key = (name: string, mods: { metaKey?: boolean; ctrlKey?: boolean } = {}) => ({
  key: name,
  metaKey: mods.metaKey ?? false,
  ctrlKey: mods.ctrlKey ?? false,
})

describe('isDeleteKey', () => {
  it('Delete, ⌘⌫ и Ctrl+Backspace удаляют строку', () => {
    expect(isDeleteKey(key('Delete'))).toBe(true)
    expect(isDeleteKey(key('Backspace', { metaKey: true }))).toBe(true)
    expect(isDeleteKey(key('Backspace', { ctrlKey: true }))).toBe(true)
  })

  it('голый Backspace и прочие клавиши - нет', () => {
    expect(isDeleteKey(key('Backspace'))).toBe(false)
    expect(isDeleteKey(key('Enter'))).toBe(false)
  })
})
