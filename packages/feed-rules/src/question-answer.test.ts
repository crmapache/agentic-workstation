import { it, expect, describe } from 'vitest'

import { questionAnswer } from './question-answer'

describe('ответ на вопрос с вариантами', () => {
  it('один из многих: свой текст и есть выбор, без него - вариант', () => {
    expect(questionAnswer(false, ['A'], '  ')).toBe('A')
    expect(questionAnswer(false, [], ' my way ')).toBe('my way')
    expect(questionAnswer(false, ['A'], 'my way')).toBe('my way')
  })

  it('несколько: свой текст встаёт к отмеченным, а не вместо них', () => {
    expect(questionAnswer(true, ['A', 'B'], 'and C')).toBe('A, B, and C')
    expect(questionAnswer(true, ['A', 'B'], '')).toBe('A, B')
    expect(questionAnswer(true, [], 'only mine')).toBe('only mine')
    expect(questionAnswer(true, [], ' ')).toBe('')
  })
})
