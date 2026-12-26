import { it, expect, describe } from 'vitest'

import { entityOp } from './EntityModal.utils'

const COLUMN = { kind: 'group' as const, id: 'g' }
const opened = { title: 'Done', subtitle: '', done: false }

describe('окно листа и колонки', () => {
  it('правка уносит только тронутое; ничего не тронули - правки нет', () => {
    expect(entityOp(COLUMN, opened, opened)).toBeNull()
    expect(entityOp(COLUMN, opened, { ...opened, done: true })).toEqual({
      kind: 'group.update',
      id: 'g',
      done: true,
    })
    expect(entityOp(COLUMN, opened, { ...opened, title: 'Closed', subtitle: 'A' })).toEqual({
      kind: 'group.update',
      id: 'g',
      title: 'Closed',
      subtitle: 'A',
    })
  })

  it('у листа подзаголовок - описание, сделанного у него нет', () => {
    const list = { title: 'Main', subtitle: 'A', done: null }

    expect(entityOp({ kind: 'list', id: 'l' }, list, { ...list, subtitle: '' })).toEqual({
      kind: 'list.update',
      id: 'l',
      description: '',
    })
  })
})
