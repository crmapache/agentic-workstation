import { it, expect } from 'vitest'

import { codeDigits } from './CodeField.utils'

it('берёт цифры кода из того, что вставили', () => {
  expect(codeDigits('482 916', 6)).toBe('482916')
  expect(codeDigits('Your code (2026): 482916', 6)).toBe('482916')
  expect(codeDigits('48a', 6)).toBe('48')
  expect(codeDigits('нет', 6)).toBe('')
})
