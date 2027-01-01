import { it, expect, describe } from 'vitest'

import { scenarioArgs } from './claude-scenario-args'

const features = {
  manualMode: true,
  allowSkipPermissions: false,
  safeMode: false,
  autoCompactWindow: true,
}

const launch = { levelArgs: [], contextWindow: null }

const spec = {
  sessionId: '00000000-0000-4000-8000-000000000001',
  resume: false,
  model: 'opus',
  effort: 'high',
  permissionMode: 'default',
  briefing: 'One line.',
  accountId: '',
  mcpConfig: null,
}

describe('scenario launch', () => {
  it('asks permissions over stdio, names the session and maps «ask» to manual', () => {
    const args = scenarioArgs(spec, features, launch)

    expect(args).toContain('--permission-prompt-tool')
    expect(args.slice(args.indexOf('--session-id'), args.indexOf('--session-id') + 2)).toEqual([
      '--session-id',
      spec.sessionId,
    ])
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('manual')
    expect(args).not.toContain('--setting-sources')
  })

  it('resumes a conversation on disk and passes a card’s own mode', () => {
    const args = scenarioArgs(
      { ...spec, resume: true, permissionMode: 'acceptEdits' },
      features,
      launch,
    )

    expect(args).toContain('--resume')
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('acceptEdits')
  })

  it('takes only the IDE connectors, and their file when there is one', () => {
    expect(scenarioArgs(spec, features, launch)).toContain('--strict-mcp-config')
    expect(scenarioArgs(spec, features, launch)).not.toContain('--mcp-config')

    const args = scenarioArgs({ ...spec, mcpConfig: '/tmp/gateway.json' }, features, launch)

    expect(args[args.indexOf('--mcp-config') + 1]).toBe('/tmp/gateway.json')
    expect(args).not.toContain('--allowedTools')

    const allowing = scenarioArgs(
      { ...spec, allowedTools: ['mcp__notifications'] },
      features,
      launch,
    )

    expect(allowing[allowing.indexOf('--allowedTools') + 1]).toBe('mcp__notifications')
  })

  it('drops a model or effort that is not a name, and keeps the briefing on one line', () => {
    const args = scenarioArgs(
      { ...spec, model: 'x"; rm', effort: 'huge', briefing: 'a\n"b"' },
      features,
      launch,
    )

    expect(args).not.toContain('--model')
    expect(args).not.toContain('--effort')
    expect(args[args.indexOf('--append-system-prompt') + 1]).toBe('a  b ')
  })

  it('passes the chosen context window at every instruction level, and nothing to an old CLI', () => {
    for (const instructions of ['full', 'project', 'taskOnly'] as const) {
      const chosen = { levelArgs: ['--settings', '/data/a.json'], contextWindow: 500_000 }
      const args = scenarioArgs({ ...spec, instructions }, features, chosen)
      const old = { ...features, autoCompactWindow: false }

      expect(args[args.indexOf('--autocompact') + 1]).toBe('500000')
      expect(scenarioArgs({ ...spec, instructions }, features, launch)).not.toContain(
        '--autocompact',
      )
      expect(scenarioArgs({ ...spec, instructions }, old, chosen)).toEqual(
        args.filter((arg) => arg !== '--autocompact' && arg !== '500000'),
      )
    }
  })
})
