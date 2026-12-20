import { it, expect, describe } from 'vitest'

import { EVERYWHERE } from '@shared/connector-availability'
import type { ConnectorAvailability } from '@shared/connector-availability'

import { isProjectSeen } from './inbox-scope'

const connector = (
  kind: 'workstation' | 'notifications',
  availability: ConnectorAvailability = EVERYWHERE,
  enabled = true,
) => ({ kind, enabled, availability })

const only = (...projects: string[]): ConnectorAvailability => ({ mode: 'only', projects })

describe('уведомления чужого проекта (ADR 0256)', () => {
  it('видны, пока в проекте включены коннектор IDE и уведомления', () => {
    expect(isProjectSeen([connector('workstation'), connector('notifications')], '/b')).toBe(true)
  })

  it('коннектор IDE сужен другими проектами - закрыты, как карточка трекера', () => {
    const list = [connector('workstation', only('/a')), connector('notifications')]

    expect(isProjectSeen(list, '/b')).toBe(false)
    expect(isProjectSeen(list, '/a')).toBe(true)
  })

  it('уведомления выключены в проекте или везде - тоже закрыты', () => {
    expect(
      isProjectSeen([connector('workstation'), connector('notifications', only('/a'))], '/b'),
    ).toBe(false)
    expect(
      isProjectSeen(
        [connector('workstation', EVERYWHERE, false), connector('notifications')],
        '/b',
      ),
    ).toBe(false)
  })
})
