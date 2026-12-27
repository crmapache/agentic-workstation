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

    const steps = cardChip({
      id: 'c1',
      number: 412,
      title: 'Fix',
      subtitle: '',
      description: '',
      subtasks: [
        { id: 's1', text: 'Draft', done: true, due: null, waits: 'Kory' },
        {
          id: 's2',
          text: 'Send',
          done: false,
          due: { date: '2026-12-30', time: null },
          waits: 'Nathan',
        },
      ],
    })

    // Подзадачи едут с id: отмечать их модель начинает сразу, не перечитывая карточку.
    expect(steps.text).toContain('Subtasks (1 of 2 done; mark each one done with tracker_subtasks')
    expect(steps.text).toContain('- [x] Draft - id s1')
    expect(steps.text).toContain('- [ ] Send - check on 2026-12-30 - waits for Nathan - id s2')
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
          subtasks: [
            { id: 's1', text: 'Draft', done: true, due: null, waits: '' },
            { id: 's2', text: 'Agree', done: false, due: null, waits: 'Kory' },
            { id: 's3', text: 'Send', done: false, due: null, waits: '' },
          ],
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
          subtasks: [],
        },
      ],
    })

    expect(chip).toEqual({
      kind: 'group',
      value: 'g',
      text: [
        'Friday · 2 tasks',
        'Plan - in progress, 1 of 3 subtasks done - aw://tracker/card/a',
        '#2 Ship - waits for Plan; reply from Kory - aw://tracker/card/b',
      ].join('\n'),
    })
    expect(groupChip({ id: 'g', title: 'One', tasks: [] }).text).toBe('One · 0 tasks')
  })
})
