import { it, expect, describe } from 'vitest'

import { cardChip, groupChip, groupIdOf, groupLink, cardNumberIn } from './tracker-link'
import { numberedTitle } from './tracker-text'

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

describe('ссылка на группу (ADR 0230)', () => {
  it('ссылка и id из неё; чужая строка - как есть', () => {
    expect(groupLink('g-1')).toBe('aw://tracker/group/g-1')
    expect(groupIdOf(' aw://tracker/group/g-1 ')).toBe('g-1')
    expect(groupIdOf('g-1')).toBe('g-1')
  })

  it('чип группы: на чипе - заголовок и число задач, модели - задачи со состоянием и ссылкой', () => {
    const chip = groupChip({
      id: 'g',
      title: 'Friday',
      tasks: [
        {
          id: 'a',
          number: null,
          title: 'Plan',
          done: false,
          doing: true,
          blockers: [],
          obstacles: [],
        },
        {
          id: 'b',
          number: 2,
          title: 'Ship',
          done: false,
          doing: false,
          blockers: [
            { id: 'a', number: null, title: 'Plan', done: false, queueId: null },
            { id: 'x', number: 9, title: 'Old', done: true, queueId: null },
          ],
          obstacles: [
            { id: 'o1', text: 'reply from Kory', done: false },
            { id: 'o2', text: 'access', done: true },
          ],
        },
      ],
    })

    expect(chip).toEqual({
      kind: 'group',
      value: 'g',
      text: [
        'Friday · 2 tasks',
        'Plan - in progress - aw://tracker/card/a',
        '#2 Ship - waits for Plan; reply from Kory - aw://tracker/card/b',
      ].join('\n'),
    })
    expect(groupChip({ id: 'g', title: 'One', tasks: [] }).text).toBe('One · 0 tasks')
  })
})
