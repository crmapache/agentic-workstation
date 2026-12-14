import { it, expect } from 'vitest'

import { isRecord } from './records'

it('объект с полями - да; null, массив и простые значения - нет', () => {
  expect(isRecord({ a: 1 })).toBe(true)
  expect(isRecord({})).toBe(true)
  expect(isRecord(null)).toBe(false)
  expect(isRecord([1, 2])).toBe(false)
  expect(isRecord('x')).toBe(false)
  expect(isRecord(undefined)).toBe(false)
})
