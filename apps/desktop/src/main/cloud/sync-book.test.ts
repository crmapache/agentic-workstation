import { it, expect, describe } from 'vitest'

import type { SyncEntry, SyncState } from './sync-book'
import { SyncBook } from './sync-book'
import { encodeRecord } from './sync-records'

type Kind = 'card' | 'flow'

/** Книга без диска: проверяется общая механика, а не формат файла книги. */
class MemoryBook extends SyncBook<Kind, SyncState> {
  writes = 0

  constructor() {
    super(
      new Map<string, SyncEntry<Kind>>(),
      { account: null, cursor: 0 },
      ['card', 'flow'],
      'aaaaaaaa',
      () => 1000,
    )
  }

  create(kind: Kind, values: Record<string, unknown>) {
    return this.add(kind, values)
  }

  kindOf(id: string) {
    return this.entries.get(id)?.record.kind
  }

  protected snapshot() {
    return {
      write: () => {
        this.writes += 1
      },
      label: 'memory',
    }
  }
}

describe('книга облака', () => {
  it('запись с тем же id другого вида пропускается: вид записи не меняется', () => {
    const book = new MemoryBook()
    const id = book.create('card', { title: 'Карточка' })

    book.acknowledge(id, 1, book.outgoing()[0]?.text ?? '')
    book.absorb([
      { id, rev: 2, text: encodeRecord({ id, kind: 'flow', fields: { title: ['Поток', 'zzz'] } }) },
    ])

    expect(book.kindOf(id)).toBe('card')
    expect(book.pending).toBe(0)
  })

  it('чужой вид аккаунта (другая книга) не попадает в книгу', () => {
    const book = new MemoryBook()

    book.absorb([{ id: 's1', rev: 1, text: '{"k":"secret","f":{}}' }])

    expect(book.kindOf('s1')).toBeUndefined()
  })

  it('своё новее облачного - снова к отправке; то же самое - отправлено', () => {
    const book = new MemoryBook()
    const id = book.create('card', { title: 'Новое' })
    const [mine] = book.outgoing()

    book.acknowledge(id, 1, mine?.text ?? '')
    expect(book.pending).toBe(0)

    book.absorb([
      { id, rev: 2, text: encodeRecord({ id, kind: 'card', fields: { title: ['Старое', '0'] } }) },
    ])
    expect(book.pending).toBe(1)
    expect(book.outgoing()[0]?.baseRev).toBe(2)
  })

  it('другой аккаунт - всё заново и курсор с начала', () => {
    const book = new MemoryBook()
    const id = book.create('card', { title: 'A' })

    book.acknowledge(id, 3, book.outgoing()[0]?.text ?? '')
    book.cursor = 3
    book.switchAccount('acc-2')

    expect(book.account).toBe('acc-2')
    expect(book.cursor).toBe(0)
    expect(book.outgoing()).toEqual([expect.objectContaining({ id, baseRev: 0 })])
  })
})
