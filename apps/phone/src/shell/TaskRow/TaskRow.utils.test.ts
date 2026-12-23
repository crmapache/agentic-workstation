import { it, expect, describe } from 'vitest'

import { waitsText } from './TaskRow.utils'

/** Слова ключом с подстановками: проверяется, что в строке стоит, а не перевод. */
const t = ((key: string, values: Record<string, unknown>) =>
  `${key} ${Object.values(values).join()}`) as unknown as Parameters<typeof waitsText>[0]

describe('чего ждёт задача - строкой', () => {
  it('задачи номерами, за ними обстоятельства словами', () => {
    expect(waitsText(t, [459, 460])).toBe('tracker.waitsFor #459, #460')
    expect(waitsText(t, [459], ['reply from Kory'])).toBe('tracker.waitsFor #459, reply from Kory')
    expect(waitsText(t, [], ['reply from Kory', 'access'])).toBe(
      'tracker.waitsFor reply from Kory, access',
    )
  })

  it('без номера - числом', () => {
    expect(waitsText(t, [null, 460])).toBe('tracker.waitsCount 2')
    expect(waitsText(t, [null], ['access'])).toBe('tracker.waitsCount 1, access')
  })
})
