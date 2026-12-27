import { it, expect, describe } from 'vitest'

import { placeOf, subtaskLines } from './SubtaskEditor.utils'

describe('подзадачи из текста (ADR 0296)', () => {
  it('строка - подзадача: маркеры уходят, «[x]» ставит галочку, пустых нет', () => {
    expect(
      subtaskLines('- [x] Build\n- [ ] Ship\n\n3. Announce\n• Notes\n  Plain - text\n- [X]Tight'),
    ).toEqual([
      { text: 'Build', done: true },
      { text: 'Ship', done: false },
      { text: 'Announce', done: false },
      { text: 'Notes', done: false },
      { text: 'Plain - text', done: false },
      { text: 'Tight', done: true },
    ])
    expect(subtaskLines('  \n')).toEqual([])
  })
})

describe('место подзадачи под рукой', () => {
  const list = ['a', 'b', 'c'].map((id) => ({ id }))

  it('перед соседом, после него и в конец; своё же место - не правка', () => {
    expect(placeOf(list, 'c', { id: 'a', side: 'before' })).toBe('a')
    expect(placeOf(list, 'a', { id: 'b', side: 'after' })).toBe('c')
    expect(placeOf(list, 'a', { id: 'c', side: 'after' })).toBeNull()
    expect(placeOf(list, 'a', { id: 'b', side: 'before' })).toBeUndefined()
    expect(placeOf(list, 'c', { id: 'b', side: 'after' })).toBeUndefined()
    expect(placeOf(list, 'a', { id: 'a', side: 'after' })).toBeUndefined()
  })
})
