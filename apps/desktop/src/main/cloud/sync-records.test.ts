import { it, expect, describe } from 'vitest'

import type { SyncRecord } from './sync-records'
import { sameRecords, decodeRecord, encodeRecord, mergeRecords } from './sync-records'

type Kind = 'card' | 'flow'

const isKind = (value: unknown): value is Kind => value === 'card' || value === 'flow'

const record = (fields: SyncRecord<Kind>['fields'], kind: Kind = 'card'): SyncRecord<Kind> => ({
  id: 'card-1',
  kind,
  fields,
})

describe('слияние по полю', () => {
  it('каждое поле берётся с поздней отметкой', () => {
    const local = record({ title: ['Новое имя', '2'], group: ['g1', '1'] })
    const remote = record({ title: ['Старое имя', '1'], group: ['g2', '3'], done: [true, '3'] })
    const merged = mergeRecords(local, remote)

    expect(merged.fields).toEqual({
      title: ['Новое имя', '2'],
      group: ['g2', '3'],
      done: [true, '3'],
    })
    expect(mergeRecords(remote, local).fields).toEqual(merged.fields)
  })

  it('удаление переживает старую правку другого компьютера', () => {
    const removed = record({ title: ['A', '1'], deleted: [true, '5'] })
    const stale = record({ title: ['B', '4'] })
    const merged = mergeRecords(stale, removed)

    expect(merged.fields.deleted).toEqual([true, '5'])
    expect(merged.fields.title).toEqual(['B', '4'])
  })

  it('вид после слияния - свой', () => {
    expect(mergeRecords(record({}, 'card'), record({}, 'flow')).kind).toBe('card')
  })

  it('одинаковость не зависит от порядка полей, но зависит от вида', () => {
    expect(
      sameRecords(record({ a: [1, '1'], b: [2, '1'] }), record({ b: [2, '1'], a: [1, '1'] })),
    ).toBe(true)
    expect(sameRecords(record({ a: [1, '1'] }), record({ a: [1, '2'] }))).toBe(false)
    expect(sameRecords(record({ a: [1, '1'] }), record({ a: [1, '1'], b: [2, '1'] }))).toBe(false)
    expect(sameRecords(record({ a: [1, '1'] }, 'card'), record({ a: [1, '1'] }, 'flow'))).toBe(
      false,
    )
  })
})

describe('текст записи', () => {
  it('туда и обратно', () => {
    const one = record({ title: ['Задача', '1'], due: [{ date: '2026-11-21', time: null }, '1'] })

    expect(decodeRecord('card-1', encodeRecord(one), isKind)).toEqual(one)
  })

  it('чужой вид и чужой текст - не запись этой книги, битое поле пропускается', () => {
    expect(decodeRecord('x', 'not json', isKind)).toBeNull()
    expect(decodeRecord('x', '{"k":"secret","f":{}}', isKind)).toBeNull()
    expect(
      decodeRecord('x', '{"k":"flow","f":{"title":"no stamp","rank":["a","1"]}}', isKind),
    ).toEqual({ id: 'x', kind: 'flow', fields: { rank: ['a', '1'] } })
  })
})
