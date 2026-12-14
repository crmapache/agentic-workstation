import { it, expect, describe } from 'vitest'

import { mergeRecords } from '../cloud/sync-records'
import type { TrackerRecord } from './tracker-records'
import { isAlive, isTrackerKind } from './tracker-records'

const record = (fields: TrackerRecord['fields']): TrackerRecord => ({
  id: 'card-1',
  kind: 'card',
  fields,
})

describe('записи трекера', () => {
  it('удалённая запись после слияния со старой копией - не живая', () => {
    const removed = record({ title: ['A', '1'], deleted: [true, '5'] })
    const stale = record({ title: ['B', '4'] })

    expect(isAlive(mergeRecords(stale, removed))).toBe(false)
    expect(isAlive(stale)).toBe(true)
  })

  it('виды трекера - только виды доски', () => {
    expect(['space', 'project', 'flow', 'group', 'card'].every(isTrackerKind)).toBe(true)
    expect(isTrackerKind('secret')).toBe(false)
    expect(isTrackerKind('secret-folder')).toBe(false)
  })
})
