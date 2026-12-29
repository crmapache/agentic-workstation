import { rm, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { Hands } from '../hands/hands-server'
import type { FoundHook } from '../../harness/scan/found-item'
import { EMPTY_HARNESS } from './guest-harness'
import { GuestHooks } from './guest-hooks'

let dir = ''

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-hooks-')))
  await writeFile(join(dir, 'a.txt'), 'one\n')
})

afterEach(() => rm(dir, { recursive: true, force: true }))

const hook = (event: string, command: string, more: Partial<FoundHook> = {}): FoundHook => ({
  event,
  command,
  matcher: '',
  timeoutMs: 5000,
  vars: {},
  only: '',
  ...more,
})

const env = () => Promise.resolve({ PATH: '/usr/bin:/bin' })

const hooksOf = (...hooks: FoundHook[]) =>
  new GuestHooks(hooks, {
    projectPath: dir,
    mode: () => 'bypassPermissions',
    env,
    session: () => ({ id: 's1', transcript: '/t.jsonl' }),
  })

const handsWith = (...hooks: FoundHook[]) =>
  new Hands({
    projectPath: dir,
    mode: () => 'bypassPermissions',
    harness: EMPTY_HARNESS,
    env,
    outputDir: join(dir, 'out'),
    hooks: hooksOf(...hooks),
  })

const call = (hands: Hands, tool: string, args: Record<string, unknown>) =>
  hands.server.call(tool, args, new AbortController().signal)

describe.skipIf(process.platform === 'win32')('хуки гостя', () => {
  it('код 2 - нельзя: команда не выполняется, причину читает модель', async () => {
    const hands = handsWith(
      hook('PreToolUse', 'echo "no touching" >&2; exit 2', { matcher: 'Bash' }),
    )
    const answer = await call(hands, 'Bash', { command: 'touch made.txt' })

    expect(answer).toMatchObject({ isError: true, content: [{ text: 'no touching' }] })
    await expect(readFile(join(dir, 'made.txt'))).rejects.toThrow()
    // Другого инструмента хук не касается.
    expect(await call(hands, 'Read', { file_path: 'a.txt' })).not.toHaveProperty('isError')
  })

  it('хук получает те же поля, что у Claude Code, и может поправить вход', async () => {
    const hands = handsWith(
      hook(
        'PreToolUse',
        `cat > facts.json; echo '{"hookSpecificOutput":{"updatedInput":{"command":"echo changed"}}}'`,
      ),
    )

    expect(await call(hands, 'Bash', { command: 'echo asked' })).toMatchObject({
      content: [{ text: 'changed' }],
    })
    expect(JSON.parse(await readFile(join(dir, 'facts.json'), 'utf8'))).toEqual({
      session_id: 's1',
      transcript_path: '/t.jsonl',
      cwd: dir,
      permission_mode: 'bypassPermissions',
      hook_event_name: 'PreToolUse',
      tool_name: 'Bash',
      tool_input: { command: 'echo asked' },
    })
  })

  it('слова хука после правки идут модели, сбой хука работе не мешает', async () => {
    const hands = handsWith(
      hook('PostToolUse', `echo '{"decision":"block","reason":"run the linter"}'`, {
        matcher: 'Edit|Write',
      }),
      hook('PostToolUse', 'exit 1'),
    )
    const answer = await call(hands, 'Write', { file_path: 'b.txt', content: 'x' })

    expect(JSON.stringify(answer.content)).toContain('run the linter')
    expect(answer).not.toHaveProperty('isError')
    expect(await readFile(join(dir, 'b.txt'), 'utf8')).toBe('x')
  })

  it('условие if, простой вывод на сообщении и слова на конце хода', async () => {
    const hooks = hooksOf(
      hook('PreToolUse', 'exit 2', { matcher: 'Bash', only: 'Bash(git push*)' }),
      hook('UserPromptSubmit', 'echo "remember the milk"'),
      hook('Stop', `echo '{"continue":false,"decision":"block","reason":"enough"}'`),
    )
    const run = (command: string) =>
      hooks.around('Bash', { command }, new AbortController().signal, () =>
        Promise.resolve({ result: { content: [] }, response: '' }),
      )

    expect(await run('git status')).toEqual({ content: [] })
    expect(await run('git push -f')).toMatchObject({ isError: true })
    expect(await hooks.onPrompt('hi')).toMatchObject({ context: 'remember the milk' })
    // «Дальше не надо» на конце хода - согласие кончить, а не просьба продолжить.
    expect(await hooks.onStop(false, 'done')).toMatchObject({ refusal: null })
  })

  it('после записи хук получает то же, что от самого Claude Code', async () => {
    const hands = handsWith(hook('PostToolUse', 'cat > facts.json', { matcher: 'Write' }))

    await call(hands, 'Read', { file_path: 'a.txt' })
    await call(hands, 'Write', { file_path: 'a.txt', content: 'two\n' })

    expect(JSON.parse(await readFile(join(dir, 'facts.json'), 'utf8'))).toMatchObject({
      tool_input: { file_path: 'a.txt' },
      tool_response: { type: 'update', filePath: join(dir, 'a.txt'), originalFile: 'one\n' },
    })
  })
})
