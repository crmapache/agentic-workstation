import { it, expect, describe } from 'vitest'

import type { SourceSync, CalendarSourceView } from '@shared/calendar'
import { IDLE_SYNC } from '@shared/calendar'

import { failedCount } from './SourcesPanel.utils'

const source = (id: string, sync: Partial<SourceSync>): CalendarSourceView => ({
  id,
  name: id,
  color: 0,
  visible: true,
  inOverlaps: true,
  kind: 'ics',
  urlMask: 'https://ics.example',
  sync: { ...IDLE_SYNC, ...sync },
})

describe('точка сбоя на кнопке панели календарей', () => {
  it('считает не прочитавшиеся, в том числе с прежней удачей', () => {
    expect(
      failedCount([
        source('ok', { lastOkAt: 1, count: 3 }),
        source('offline', { failure: 'network' }),
        source('stale', { lastOkAt: 1, failure: 'signed-out' }),
      ]),
    ).toBe(2)
  })

  it('читается заново, ждёт экрана, новый и подозрительно пустой - не сбой', () => {
    expect(
      failedCount([
        source('running', { phase: 'running', failure: 'network' }),
        source('queued', { phase: 'queued', failure: 'network' }),
        source('away', { phase: 'away', failure: 'profile-offline' }),
        source('new', {}),
        source('empty', { lastOkAt: 1, warning: 'suspicious-empty' }),
      ]),
    ).toBe(0)
  })
})
