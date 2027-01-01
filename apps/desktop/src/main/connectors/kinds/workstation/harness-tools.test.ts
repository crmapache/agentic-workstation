import { it, vi, expect, describe } from 'vitest'

import type { HarnessItem, HarnessState } from '@shared/harness'

import type { WorkstationPorts } from '../../../workstation/workstation-link'
import { scopedPorts } from '../../../workstation/workstation-scope'
import { HARNESS_TOOLS } from './harness-tools'

const item = (fields: Partial<HarnessItem>): HarnessItem => ({
  id: fields.name ?? 'x',
  provider: 'claude',
  level: 'user',
  kind: 'skill',
  name: 'x',
  group: null,
  file: '/skills/x/SKILL.md',
  line: null,
  trigger: { type: 'invoke', command: '/x', model: true },
  rawDescription: 'raw',
  startTokens: 0,
  inactive: null,
  notes: [],
  sharedWith: [],
  card: null,
  freshness: 'new',
  ...fields,
})

const STATE: HarnessState = {
  projectPath: '/work/app',
  items: [
    item({
      name: 'adr',
      card: { title: 'Decision log', summary: 'Writes ADRs', details: [] },
      freshness: 'fresh',
    }),
    item({
      name: 'notion',
      kind: 'mcp',
      trigger: { type: 'tools' },
      inactive: { reason: 'ide-mcp' },
    }),
    item({ name: 'adr', provider: 'codex' }),
  ],
  language: 'en',
  pending: { added: 2, changed: 0 },
  sync: { status: 'idle' },
  only: null,
}

const portsWith = (state: (path: string | null) => Promise<HarnessState>) =>
  ({
    projects: {
      state: () => ({
        projects: [{ id: 'p1', name: 'app', rootPath: '/work/app' }],
        recentProjects: [{ id: 'p2', name: 'other', rootPath: '/work/other' }],
        activeProjectId: 'p1',
      }),
    },
    // Остальные порты сужение по проектам оборачивает сразу - им хватает пустых.
    scenarios: {},
    tasks: { runs: {} },
    tracker: {},
    panels: () => [],
    harness: () => ({ state }),
  }) as unknown as WorkstationPorts

const call = { launch: { projectPath: '/work/app' }, signal: undefined } as never
const [tool] = HARNESS_TOOLS

describe('list_harness', () => {
  it('reads the project of the chat, filters and says why an item does not work in the IDE', async () => {
    const state = vi.fn(() => Promise.resolve(STATE))
    const result = (await tool?.run({ provider: 'claude' }, portsWith(state), call)) as {
      items: Record<string, unknown>[]
      cardsWaitingForSync: number
    }

    expect(tool?.access).toBe('read')
    expect(state).toHaveBeenCalledWith('/work/app')
    expect(result.cardsWaitingForSync).toBe(2)
    expect(result.items).toEqual([
      expect.objectContaining({ name: 'adr', title: 'Decision log', summary: 'Writes ADRs' }),
      expect.objectContaining({ name: 'notion', notActiveInIde: 'ide-mcp' }),
    ])
  })

  it('says that the project uses only its own harness and whether HARNESS.md is approved', async () => {
    const personal = item({ name: 'adr', inactive: { reason: 'project-only' } })
    const only: HarnessState['only'] = {
      isOn: true,
      isBroken: false,
      origin: null,
      file: { status: 'changed', approvedAt: 1, hash: 'h', diff: [] },
      codexHooks: [],
    }
    const on = portsWith(() => Promise.resolve({ ...STATE, items: [personal], only }))

    expect(await tool?.run({}, on, call)).toMatchObject({
      projectHarnessOnly: true,
      harnessFile: 'HARNESS.md changed after the person approved it',
      items: [{ name: 'adr', notActiveInIde: 'project-only' }],
    })

    const off = await tool?.run(
      {},
      portsWith(() => Promise.resolve(STATE)),
      call,
    )

    expect(off).toMatchObject({ projectHarnessOnly: false })
    expect(off).not.toHaveProperty('harnessFile')
  })

  it('finds by words of the card and narrows by kind', async () => {
    const ports = portsWith(() => Promise.resolve(STATE))
    const byWords = (await tool?.run({ query: 'decision' }, ports, call)) as { total: number }
    const byKind = (await tool?.run({ kind: 'mcp' }, ports, call)) as { total: number }

    expect(byWords.total).toBe(1)
    expect(byKind.total).toBe(1)
  })

  it('does not show a project where the person turned the IDE connector off', async () => {
    const ports = scopedPorts(
      portsWith(() => Promise.resolve(STATE)),
      (path) => path === '/work/app',
    )

    await expect(tool?.run({ project: '/work/other' }, ports, call)).rejects.toThrow()
  })
})
