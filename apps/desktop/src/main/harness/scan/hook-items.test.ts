import { rmSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe } from 'vitest'

import { hookItems } from './hook-items'

const home = mkdtempSync(join(tmpdir(), 'harness-hooks-'))

afterAll(() => rmSync(home, { recursive: true, force: true }))

const block = (hooks: unknown) => ({
  provider: 'claude' as const,
  level: 'user' as const,
  label: '~/.claude/settings.json',
  file: join(home, 'settings.json'),
  hooks,
  vars: { HOME: home },
})

describe('hookItems', () => {
  it('takes the script after an interpreter and names the hook by it', async () => {
    writeFileSync(join(home, 'guard.py'), 'print("guard")\n')

    const [item] = await hookItems(
      block({
        PreToolUse: [
          {
            matcher: 'Bash',
            hooks: [{ type: 'command', command: '/usr/bin/python3 "$HOME/guard.py"' }],
          },
        ],
      }),
    )

    expect(item?.name).toBe('guard.py')
    expect(item?.file).toBe(join(home, 'guard.py'))
    expect(item?.trigger).toEqual({ type: 'event', event: 'PreToolUse', matcher: 'Bash' })
    expect(item?.content).toContain('print("guard")')
  })

  it('notes a script that is gone', async () => {
    const [item] = await hookItems(
      block({ Stop: [{ hooks: [{ type: 'command', command: '~/missing.sh' }] }] }),
    )

    expect(item?.notes).toEqual([{ type: 'missing-file', path: join(home, 'missing.sh') }])
  })

  it('changes its fingerprint when only the script changes', async () => {
    const hooks = { Stop: [{ hooks: [{ type: 'command', command: '$HOME/done.sh' }] }] }

    writeFileSync(join(home, 'done.sh'), 'echo one\n')

    const [first] = await hookItems(block(hooks))

    writeFileSync(join(home, 'done.sh'), 'echo two, a longer line\n')

    const [second] = await hookItems(block(hooks))

    expect(first?.hash).not.toBe(second?.hash)
  })

  it('gives every handler of a group its own item', async () => {
    const items = await hookItems(
      block({
        SessionStart: [{ hooks: [{ command: 'echo a' }, { type: 'prompt', prompt: 'Check' }] }],
      }),
    )

    expect(items.map((item) => item.name)).toEqual(['echo a', 'Check'])
  })
})
