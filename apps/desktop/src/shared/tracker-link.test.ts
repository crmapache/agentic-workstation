import { it, expect, describe } from 'vitest'

import { cardChip, cardNumberIn, numberedTitle } from './tracker-link'

describe('номер карточки словами (ADR 0229)', () => {
  it('«#412» и «412» - номер, ссылка, id и ноль - нет', () => {
    expect(cardNumberIn('#412')).toBe(412)
    expect(cardNumberIn(' 412 ')).toBe(412)
    expect(cardNumberIn('#0')).toBeNull()
    expect(cardNumberIn('aw://tracker/card/412')).toBeNull()
    expect(cardNumberIn('3f2c1a4e-0000-4000-8000-000000000412')).toBeNull()
    expect(cardNumberIn('# 412')).toBeNull()
  })

  it('номер - первым словом заголовка, без номера - один заголовок', () => {
    expect(numberedTitle({ title: 'Fix', number: 412 })).toBe('#412 Fix')
    expect(numberedTitle({ title: 'Fix', number: null })).toBe('Fix')
  })

  it('чип карточки несёт номер в заголовке: на чипе и у модели «#412 Fix»', () => {
    const chip = cardChip({ id: 'c1', number: 412, title: 'Fix', subtitle: 'now', description: '' })

    expect(chip).toEqual({ kind: 'card', value: 'c1', text: '#412 Fix\nnow' })
  })
})
