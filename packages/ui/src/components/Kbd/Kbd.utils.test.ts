import { it, expect, describe } from 'vitest'

import { isSymbolKey } from './Kbd.utils'

describe('isSymbolKey', () => {
  it('знак без букв и цифр - рисунок, буква, цифра и имя клавиши - подпись', () => {
    expect(['⌘', '⇧', '↵', '⌫'].map(isSymbolKey)).toEqual([true, true, true, true])
    expect(['F', '1', 'Ctrl', 'Esc'].map(isSymbolKey)).toEqual([false, false, false, false])
  })
})
