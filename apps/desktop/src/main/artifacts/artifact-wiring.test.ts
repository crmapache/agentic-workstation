import { it, expect } from 'vitest'

import { guestWordsItem, readWordsItems } from './artifact-wiring'

const words = (id: string) =>
  guestWordsItem(
    {
      id,
      title: 'Trip',
      count: 2,
      message: { id: 'm', uid: 'g', by: 'Lena', time: 1, text: 'see [here](https://x) *now*' },
    },
    '/work/trips',
  )

it('слова гостя в уведомлении - без разметки, счёт остальных - строкой', () => {
  expect(words('a').body).toBe('> see \\[here\\](https://x) \\*now\\*\n\nAnd 1 more.')
  expect(words('a').projectPath).toBe('/work/trips')
})

it('прочли на странице или её больше нет - уведомление уходит, чужие не трогаются', () => {
  const [read, fresh, other] = [words('read'), words('fresh'), { ...words('x'), key: 'calendar:1' }]
  const done = { ...words('done'), doneAt: 5 }

  expect(readWordsItems([read, fresh, other, done], new Set(['fresh']))).toEqual([read.id])
})
