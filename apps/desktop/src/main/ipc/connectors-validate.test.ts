import { it, expect, describe } from 'vitest'

import type { ConnectorKind } from '@shared/connectors'

import { assertAddRequest } from './connectors-validate'

/** Что отвечает проверка на просьбу добавить коннектор вида: сама просьба или отказ. */
const outcomeOf = (kind: ConnectorKind): unknown => {
  try {
    return assertAddRequest({ kind, label: 'Work' })
  } catch {
    return 'refused'
  }
}

describe('просьба добавить коннектор', () => {
  it('встроенные не добавляются, «один на IDE» - без подписи', () => {
    const kinds: ConnectorKind[] = [
      'browser',
      'computer',
      'walkthrough',
      'notifications',
      'workstation',
      'vault',
    ]

    expect(kinds.map(outcomeOf)).toEqual([
      { kind: 'browser' },
      { kind: 'computer' },
      { kind: 'walkthrough' },
      'refused',
      'refused',
      'refused',
    ])
  })
})
