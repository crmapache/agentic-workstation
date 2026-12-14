import { it, vi, expect, describe } from 'vitest'

import type { PanelPort, WorkstationPorts, ScopedScenariosPort } from './workstation-link'
import { scopedPorts } from './workstation-scope'

/**
 * Граница проектов коннектора самой IDE (ADR 0090): каждое обёрнутое действие с путём чужого
 * проекта или с id его разговора - отказ, а в разрешённом проекте доходит до порта как есть.
 */

const OPEN = '/work/app'
const CLOSED = '/work/other'
const allowed = (path: string) => path === OPEN

const scenarios = (): ScopedScenariosPort => ({
  queuesView: vi.fn(() => ({ queues: [], live: [], folders: [] })),
  start: vi.fn(),
  act: vi.fn(),
  run: vi.fn(),
  control: vi.fn(),
  answer: vi.fn(),
  tell: vi.fn(),
  carryOn: vi.fn(),
  shelves: vi.fn(),
  fetch: vi.fn(),
  delete: vi.fn(),
  save: vi.fn(),
  schedule: vi.fn(),
  unschedule: vi.fn(),
})

const panel = (): PanelPort =>
  ({
    provider: 'claude',
    info: vi.fn(() => null),
    getState: vi.fn(() => ({
      conversations: [
        { id: 'mine', projectPath: OPEN },
        { id: 'theirs', projectPath: CLOSED },
      ],
    })),
    getFeed: vi.fn(),
    send: vi.fn(),
    enqueue: vi.fn(),
    interrupt: vi.fn(),
    history: vi.fn(),
    openHistory: vi.fn(),
    newConversation: vi.fn(),
    newTabMode: vi.fn(),
  }) as unknown as PanelPort

const portsWith = (raw: { scenarios: ScopedScenariosPort; panel: PanelPort }) =>
  scopedPorts(
    { scenarios: raw.scenarios, panels: () => [raw.panel] } as unknown as WorkstationPorts,
    allowed,
  )

describe('граница проектов коннектора IDE', () => {
  it('сценарии: путь чужого проекта - отказ у каждого действия с путём, свой - доходит', async () => {
    const raw = scenarios()
    const ports = portsWith({ scenarios: raw, panel: panel() })
    const calls: [keyof ScopedScenariosPort, unknown[]][] = [
      ['run', ['r1']],
      ['control', ['r1', 'pause', 'running']],
      ['answer', ['r1', true, '', null]],
      ['tell', ['r1', 'hi', []]],
      ['shelves', []],
      ['fetch', ['s1', 'project']],
      ['delete', ['s1', 'project']],
      ['save', [{}, 'project']],
      ['schedule', [{}]],
      ['unschedule', ['h1']],
    ]

    for (const [name, rest] of calls) {
      const act = ports.scenarios[name] as (path: string, ...args: unknown[]) => unknown

      expect(() => act(CLOSED, ...rest), name).toThrow(/turned off/)
      await act(OPEN, ...rest)
      expect(raw[name], name).toHaveBeenCalledWith(OPEN, ...rest)
    }
  })

  it('панель: разговор чужого проекта - отказ по id, новый разговор и история - только в своём', async () => {
    const raw = panel()
    const ports = portsWith({ scenarios: scenarios(), panel: raw })
    const [scoped] = ports.panels()

    if (!scoped) throw new Error('нет панели')

    expect(scoped.getState().conversations.map((one) => one.id)).toEqual(['mine'])

    for (const act of [
      () => scoped.getFeed('theirs'),
      () => scoped.send('theirs', { text: 'x', images: [] }),
      () => scoped.enqueue('theirs', { text: 'x', images: [] }),
      () => scoped.interrupt('theirs'),
      () => scoped.history(CLOSED),
      () => scoped.openHistory(CLOSED, 's1'),
      () => scoped.newConversation(CLOSED, {}),
      () => scoped.newTabMode?.(CLOSED),
    ]) {
      expect(act).toThrow(/turned off/)
    }

    await scoped.send('mine', { text: 'x', images: [] })
    await scoped.history(OPEN)
    expect(raw.send).toHaveBeenCalledWith('mine', { text: 'x', images: [] })
    expect(raw.history).toHaveBeenCalledWith(OPEN)
  })
})
