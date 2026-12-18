import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { HarnessItem } from '@shared/harness'

import {
  nameOf,
  statusOf,
  foldKeyOf,
  sectionsOf,
  tokensLabel,
  triggerLabel,
  visibleItems,
} from './harness.utils'

const t = ((key: string, options?: Record<string, unknown>) =>
  options ? `${key} ${JSON.stringify(options)}` : key) as unknown as TFunction

const item = (fields: Partial<HarnessItem>): HarnessItem => ({
  id: fields.name ?? 'x',
  provider: 'claude',
  level: 'user',
  kind: 'skill',
  name: 'x',
  group: null,
  file: null,
  line: null,
  trigger: { type: 'always' },
  rawDescription: '',
  startTokens: 0,
  inactive: null,
  notes: [],
  sharedWith: [],
  card: null,
  freshness: 'new',
  ...fields,
})

describe('visibleItems', () => {
  const items = [
    item({ name: 'adr', card: { title: 'Decision log', summary: 'Writes ADRs', details: [] } }),
    item({ name: 'dev', kind: 'agent' }),
    item({ name: 'adr', provider: 'codex' }),
  ]

  it('filters by provider, kind and words of the card', () => {
    expect(visibleItems(items, 'claude', '', []).map((one) => one.name)).toEqual(['adr', 'dev'])
    expect(visibleItems(items, 'claude', '', ['agent']).map((one) => one.name)).toEqual(['dev'])
    expect(visibleItems(items, 'claude', 'decision', []).map((one) => one.name)).toEqual(['adr'])
  })
})

describe('sectionsOf', () => {
  it('goes from general to particular and counts only working items in the weight', () => {
    const items = [
      item({ name: 'p', level: 'project', startTokens: 50 }),
      item({ name: 'u', level: 'user', kind: 'instructions', startTokens: 100 }),
      item({ name: 'off', level: 'user', startTokens: 30, inactive: { reason: 'ide-mcp' } }),
    ]
    const sections = sectionsOf(items, 'level', t)

    expect(sections.map((section) => [section.key, section.tokens])).toEqual([
      ['level:user', 100],
      ['level:project', 50],
    ])
    expect(sections[0]?.groups.map((group) => [group.key, group.kind])).toEqual([
      ['level:user/kind:instructions', 'instructions'],
      ['level:user/kind:skill', 'skill'],
    ])
    expect(
      sectionsOf(items, 'kind', t).map((section) => [
        section.key,
        section.groups.map((group) => [group.key, group.kind]),
      ]),
    ).toEqual([
      ['kind:instructions', [['kind:instructions/level:user', null]]],
      [
        'kind:skill',
        [
          ['kind:skill/level:user', null],
          ['kind:skill/level:project', null],
        ],
      ],
    ])
  })

  it('keeps a plugin level and the plugin kind apart in fold keys', () => {
    const items = [item({ name: 'p', level: 'plugin', kind: 'plugin' })]

    expect(sectionsOf(items, 'level', t)[0]?.groups[0]?.key).toBe('level:plugin/kind:plugin')
    expect(sectionsOf(items, 'kind', t)[0]?.groups[0]?.key).toBe('kind:plugin/level:plugin')
    expect(foldKeyOf('codex', 'level:plugin')).toBe('codex|level:plugin')
  })
})

describe('labels', () => {
  it('puts not working in IDE above notes and freshness', () => {
    expect(
      statusOf(item({ inactive: { reason: 'disabled' }, notes: [{ type: 'no-match' }] }), t)?.tone,
    ).toBe('neutral')
    expect(statusOf(item({ notes: [{ type: 'no-match' }] }), t)?.tone).toBe('warning')
    expect(statusOf(item({ freshness: 'fresh' }), t)).toBeNull()
  })

  it('writes weight and triggers briefly', () => {
    expect(tokensLabel(640)).toBe('≈ 640')
    expect(tokensLabel(12_400)).toBe('≈ 12.4k')
    expect(triggerLabel({ type: 'paths', globs: ['a', 'b', 'c'] }, t)).toBe(
      'harness.trigger.pathsMore {"globs":"a, b","count":1}',
    )
    expect(triggerLabel({ type: 'invoke', command: null, model: false }, t)).toBe(
      'harness.trigger.manual',
    )
  })

  it('names an item by its command once, and the trigger does not repeat it', () => {
    const adr = item({ name: 'adr', trigger: { type: 'invoke', command: '/adr', model: true } })

    expect(nameOf(adr)).toBe('adr')
    expect(triggerLabel(adr.trigger, t)).toBe('harness.trigger.commandOrModel')
    expect(triggerLabel({ type: 'invoke', command: '/arch-fix', model: false }, t)).toBe(
      'harness.trigger.command',
    )
    expect(
      nameOf(
        item({ name: 'reviewer', trigger: { type: 'invoke', command: '@reviewer', model: true } }),
      ),
    ).toBe('@reviewer')
    expect(
      nameOf(item({ name: 'ai-tells.py', trigger: { type: 'event', event: 'Stop', matcher: '' } })),
    ).toBe('ai-tells.py')
  })
})
