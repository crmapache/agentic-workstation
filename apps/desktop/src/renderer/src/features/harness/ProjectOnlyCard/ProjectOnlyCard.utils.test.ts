import type { TFunction } from 'i18next'
import { it, expect, describe } from 'vitest'

import type { CodexHookView } from '@shared/project-harness'

import { hookRows, whenLabel } from './ProjectOnlyCard.utils'

const t = ((key: string, options?: Record<string, unknown>) =>
  options ? `${key} ${JSON.stringify(options)}` : key) as unknown as TFunction

const hook = (command: string, event: string, fields: Partial<CodexHookView> = {}) => ({
  key: `${command}:${event}`,
  matcher: '',
  command,
  event,
  ...fields,
})

describe('hookRows', () => {
  it('makes one row of a script, with its moments in the order of a chat', () => {
    const [row, ...rest] = hookRows(
      [hook('gate', 'subagentStop'), hook('gate', 'futureEvent'), hook('gate', 'sessionStart')],
      [{ command: 'gate', name: 'gate.py', title: 'Gate of tasks' }],
    )

    expect(rest).toEqual([])
    expect(row).toMatchObject({ name: 'gate.py', title: 'Gate of tasks' })
    expect(row?.hooks.map((one) => one.event)).toEqual([
      'sessionStart',
      'subagentStop',
      'futureEvent',
    ])
  })

  it('puts busier scripts first, then the ones that run earlier in a chat', () => {
    const rows = hookRows(
      [
        hook('text', 'stop'),
        hook('start', 'sessionStart'),
        hook('gate', 'preToolUse'),
        hook('gate', 'subagentStop'),
      ],
      [],
    )

    expect(rows.map((row) => row.command)).toEqual(['gate', 'start', 'text'])
    expect(rows[2]).toMatchObject({ name: 'text', title: null })
  })
})

describe('whenLabel', () => {
  it('names the only moment of a script and counts several', () => {
    const matcher = '^(mcp__(browser[-_]chrome|computer|github)__type|Bash|Edit)$'

    expect(whenLabel([hook('a', 'preToolUse', { matcher })], t)).toBe(
      'harness.only.hooks.events.preToolUse · connectors.kinds.browser.name, connectors.kinds.computer.name, github, Bash, Edit',
    )
    expect(whenLabel([hook('a', 'stop')], t)).toBe('harness.only.hooks.events.stop')
    expect(whenLabel([hook('a', 'later', { matcher: '\\w+' })], t)).toBe('later · \\w+')
    expect(whenLabel([hook('a', 'stop'), hook('a', 'preToolUse')], t)).toContain('"count":2')
  })
})
