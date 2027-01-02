import { it, expect, describe } from 'vitest'

import { matcherGroups } from './matcher.utils'

describe('matcherGroups', () => {
  it('reads a list of tools', () => {
    expect(matcherGroups('^Bash$')).toEqual([{ server: null, names: ['Bash'] }])
    expect(matcherGroups('startup|resume|clear')).toEqual([
      { server: null, names: ['startup', 'resume', 'clear'] },
    ])
    expect(matcherGroups('^(task-checker|check-code)$')).toEqual([
      { server: null, names: ['task-checker', 'check-code'] },
    ])
  })

  it('groups MCP tools by server, nested choices included', () => {
    expect(matcherGroups('^(mcp__(browser[-_]chrome|computer)__(send|type)|Bash)$')).toEqual([
      { server: 'browser-chrome', names: ['send', 'type'] },
      { server: 'computer', names: ['send', 'type'] },
      { server: null, names: ['Bash'] },
    ])
  })

  it('drops an optional part of a name', () => {
    expect(matcherGroups('^(Agent|(collaboration[._]*)?spawn_agent)$')).toEqual([
      { server: null, names: ['Agent', 'spawn_agent'] },
    ])
  })

  it('takes a whole server without naming its tools', () => {
    expect(matcherGroups('mcp__github__.*')).toEqual([{ server: 'github', names: [] }])
    expect(matcherGroups('mcp__github')).toEqual([{ server: 'github', names: [] }])
    expect(matcherGroups('Notebook.*')).toEqual([{ server: null, names: ['Notebook*'] }])
  })

  it('says "always" when there is no condition', () => {
    for (const matcher of ['', '*', '.*', '^.*$']) expect(matcherGroups(matcher)).toEqual([])
  })

  it('leaves alone a rule that is not a list of names', () => {
    for (const matcher of [
      '^(?!Bash).*$',
      'tool_[0-9]+',
      '\\w+',
      '[^B]ash',
      '(Bash',
      'Bash)',
      'Ba[sh',
      '(Bash)?',
      '(a|b|c|d)(a|b|c|d)(a|b|c|d)',
    ]) {
      expect(matcherGroups(matcher), matcher).toBeNull()
    }
  })
})
