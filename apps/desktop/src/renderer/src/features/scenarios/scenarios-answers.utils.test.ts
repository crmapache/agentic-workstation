import { it, expect, describe } from 'vitest'

import { answerChips } from './scenarios-answers.utils'

describe('ответы чипами', () => {
  it('пустые не рисуются, ссылка - хвостом, длинное - первой строкой', () => {
    expect(
      answerChips({
        ticket: 'https://tracker.example/browse/ABC-12',
        notes: '  ',
        branch: 'alex/totals\nsecond line',
      }),
    ).toEqual([
      { name: 'ticket', value: 'tracker.example/browse/ABC-12', link: true },
      { name: 'branch', value: 'alex/totals', link: false },
    ])
  })
})
