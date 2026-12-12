import { it, expect, describe } from 'vitest'

import type { FoundItem, ScanContext, HarnessSource } from './found-item'
import { foundItem } from './found-item'
import { applyRank, scanHarness } from './harness-scan'

const skill = (level: FoundItem['level'], name: string, extra: Partial<FoundItem> = {}) =>
  foundItem({
    provider: 'claude',
    level,
    kind: 'skill',
    name,
    trigger: { type: 'invoke', command: `/${name}`, model: true },
    rawDescription: '',
    content: `${level} ${name}`,
    slot: `skill:${name}`,
    ...extra,
  })

const userFirst = (item: FoundItem) => (item.level === 'user' ? 0 : 1)

const context = {} as ScanContext

const source = (provider: HarnessSource['provider'], items: FoundItem[]): HarnessSource => ({
  provider,
  scan: () => Promise.resolve(items),
  watch: () => [{ dir: '/tmp/x', recursive: true }],
})

describe('applyRank', () => {
  it('marks the weaker same-name item shadowed by the winning level', () => {
    const items = applyRank([skill('project', 'deploy'), skill('user', 'deploy')], userFirst)

    expect(items[0]?.inactive).toEqual({ reason: 'shadowed', by: 'user' })
    expect(items[1]?.inactive).toBeNull()
  })

  it('lets the next one win when the stronger is turned off', () => {
    const items = applyRank(
      [skill('user', 'deploy', { inactive: { reason: 'disabled' } }), skill('project', 'deploy')],
      userFirst,
    )

    expect(items[1]?.inactive).toBeNull()
  })

  it('keeps same-name items side by side without a rank', () => {
    const items = applyRank([skill('project', 'deploy'), skill('user', 'deploy')], undefined)

    expect(items.every((item) => item.inactive === null)).toBe(true)
  })
})

describe('scanHarness', () => {
  it('marks a file read by two providers as shared, not the connectors', async () => {
    const shared = { file: '/a/SKILL.md', realFile: '/real/SKILL.md' }
    const scan = await scanHarness(
      [
        source('claude', [skill('user', 'adr', shared)]),
        source('codex', [skill('user', 'adr', { ...shared, provider: 'codex' })]),
      ],
      context,
    )

    expect(scan.items.map((item) => item.sharedWith)).toEqual([['codex'], ['claude']])
    expect(scan.watch).toHaveLength(1)
  })

  it('gives equal items distinct ids and survives a failing source', async () => {
    const broken: HarnessSource = {
      provider: 'kimi',
      scan: () => Promise.reject(new Error('boom')),
      watch: () => [],
    }
    const scan = await scanHarness(
      [source('claude', [skill('user', 'a'), skill('user', 'a')]), broken],
      context,
    )
    const [first, second] = scan.items

    expect(scan.items).toHaveLength(2)
    expect(first?.id).not.toBe(second?.id)
  })
})
