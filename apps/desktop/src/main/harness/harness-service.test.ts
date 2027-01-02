import { rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, afterAll, describe } from 'vitest'

import type { HarnessState } from '@shared/harness'
import type { ProjectHarnessView } from '@shared/project-harness'

import type { HarnessDesk } from '../project-harness/harness-desk'
import { JsonFile } from '../storage/json-file'
import type { HarnessSettings } from './harness-service'
import { HarnessService } from './harness-service'
import { CardCache } from './cards/card-cache'
import type { FoundItem, ScanContext } from './scan/found-item'
import { foundItem } from './scan/found-item'

const folder = mkdtempSync(join(tmpdir(), 'harness-service-'))

afterAll(() => rmSync(folder, { recursive: true, force: true }))

const skill = (provider: FoundItem['provider'], text: string, name = 'adr') =>
  foundItem({
    provider,
    level: 'user',
    kind: 'skill',
    name,
    file: `/skills/${name}/SKILL.md`,
    trigger: { type: 'invoke', command: `/${name}`, model: true },
    rawDescription: 'Write an ADR',
    content: text,
  })

/**
 * Служба на подделках: скан отдаёт текущий список, модель отвечает на каждый номер пачки
 * карточкой с заголовком из имени этого элемента - так видно, что карточка легла на свой.
 */
const setup = async (desk: Partial<HarnessDesk> = {}) => {
  let items = [skill('claude', 'v1'), skill('codex', 'v1'), skill('claude', 'd1', 'deploy')]
  const published: HarnessState[] = []
  const ask = vi.fn((_provider: string, request: { prompt: string }) => {
    const cards = [...request.prompt.matchAll(/<item id="(\w+)">[\s\S]*?name: (\S+)/g)].map(
      ([, id = '', name = '']) => ({ id, title: `Card of ${name}`, summary: 'S.', details: [] }),
    )

    return Promise.resolve({ text: '', output: { cards } })
  })
  const service = new HarnessService({
    sources: [{ provider: 'claude', scan: () => Promise.resolve(items), watch: () => [] }],
    cards: await CardCache.open(join(folder, `${Math.random()}.json`)),
    settings: new JsonFile<HarnessSettings>(join(folder, 'settings.json')),
    language: 'en',
    context: () => Promise.resolve({ projectPath: null } as ScanContext),
    sync: { ask, choice: () => ({ provider: 'claude', model: '' }), cwd: folder },
    desk: desk as HarnessDesk,
    onChanged: () => undefined,
    publish: (state) => published.push(state),
  })

  return { service, ask, published, change: (next: FoundItem[]) => (items = next) }
}

/** Хук Codex проекта: команда, событие и текст скрипта. */
const hook = (command: string, event: string, script = `text of ${command}`) =>
  foundItem({
    provider: 'codex',
    level: 'project',
    kind: 'hook',
    name: `${command}.py`,
    group: '.codex/hooks.json',
    file: `/hooks/${command}.py`,
    trigger: { type: 'event', event, matcher: '' },
    rawDescription: command,
    content: `Hook event: ${event}\n${script}`,
    hook: { event, matcher: '', command, timeoutMs: 1000, vars: {}, only: '' },
    hookScript: script,
  })

const settled = async (published: HarnessState[]) => {
  await vi.waitFor(() => expect(published.at(-1)?.sync.status).toBe('idle'))

  return published.at(-1)
}

describe('HarnessService', () => {
  it('describes one content once, even when two providers read it', async () => {
    const { service, ask, published } = await setup()
    const before = await service.state(null)

    expect(before.pending).toEqual({ added: 2, changed: 0 })
    expect(before.items.map((item) => item.freshness)).toEqual(['new', 'new', 'new'])

    const started = await service.sync(null)

    expect(started.sync.status).toBe('running')

    const after = await settled(published)

    expect(ask).toHaveBeenCalledTimes(1)
    expect(after?.items.map((item) => item.freshness)).toEqual(['fresh', 'fresh', 'fresh'])
    expect(after?.items.map((item) => item.card?.title)).toEqual([
      'Card of adr',
      'Card of adr',
      'Card of deploy',
    ])
    expect(after?.pending).toEqual({ added: 0, changed: 0 })
  })

  it('shows the old card as changed until the next Sync, and only that goes to the model', async () => {
    const { service, ask, published, change } = await setup()

    await service.sync(null)
    await settled(published)
    change([skill('claude', 'v2'), skill('codex', 'v1')])

    const edited = await service.sync(null)

    expect(edited.items[0]?.freshness).toBe('changed')
    expect(edited.items[0]?.card?.title).toBe('Card of adr')
    expect(edited.pending).toEqual({ added: 0, changed: 1 })

    await settled(published)

    expect(ask).toHaveBeenCalledTimes(2)
    expect(ask.mock.calls[1]?.[1].prompt).toContain('v2')
    expect(ask.mock.calls[1]?.[1].prompt).not.toContain('content:\nv1')
  })

  it('waits for Sync again in another language', async () => {
    const { service, published } = await setup()

    await service.sync(null)
    await settled(published)

    const russian = await service.setLanguage(null, 'ru')

    expect(russian.language).toBe('ru')
    expect(russian.items.every((item) => item.freshness === 'new')).toBe(true)
  })

  it('names a script of several Codex hooks by one card of its own, one hook - by the card it has', async () => {
    const view = { codexHooks: [], origin: null } as unknown as ProjectHarnessView
    const { service, ask, published, change } = await setup({ view: () => Promise.resolve(view) })

    change([hook('gate', 'PreToolUse'), hook('gate', 'Stop'), hook('kill', 'PreToolUse')])

    const before = await service.state('/app')

    expect(before.items).toHaveLength(3)
    expect(before.pending).toEqual({ added: 4, changed: 0 })
    expect(before.hookScripts).toEqual([
      { command: 'gate', name: 'gate.py', title: null },
      { command: 'kill', name: 'kill.py', title: null },
    ])

    await service.sync('/app')

    const after = await settled(published)
    const prompt = ask.mock.calls[0]?.[1].prompt

    expect(prompt).toContain('- PreToolUse for (any)\n- Stop for (any)')
    expect(prompt).toContain('fires: on the PreToolUse, Stop event')
    expect(after?.items).toHaveLength(3)
    expect(after?.pending).toEqual({ added: 0, changed: 0 })
    expect(after?.hookScripts.map((script) => script.title)).toEqual([
      'Card of gate.py',
      'Card of kill.py',
    ])

    change([hook('gate', 'PreToolUse', 'new text'), hook('gate', 'Stop', 'new text')])

    const edited = await service.sync('/app')

    expect(edited.pending).toEqual({ added: 0, changed: 3 })
    expect(edited.hookScripts).toEqual([
      { command: 'gate', name: 'gate.py', title: 'Card of gate.py' },
    ])

    await settled(published)
  })

  it('asks for no cards of scripts in a project with the personal setup', async () => {
    const view = { codexHooks: null, origin: null } as unknown as ProjectHarnessView
    const { service, change } = await setup({ view: () => Promise.resolve(view) })

    change([hook('gate', 'PreToolUse'), hook('gate', 'Stop')])

    const state = await service.state('/app')

    expect(state.hookScripts).toEqual([])
    expect(state.pending).toEqual({ added: 2, changed: 0 })
  })
})
