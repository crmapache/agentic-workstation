import { rm, chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { IsolatedCodexServer } from './isolated-server'

/** Хуки проекта у процесса без личного слоя (ADR 0321): доверие им записывает IDE, а не человек. */

/**
 * Поддельный `codex app-server`: хуки проекта читает из hooks.json папки и, как настоящий,
 * доверяет только отпечатку, который ему записали.
 */
const FAKE_SERVER = `#!/usr/bin/env node
const fs = require('node:fs')
const trusted = {}
const hook = ([key, currentHash]) => ({
  key, currentHash, source: 'project', enabled: true,
  trustStatus: !trusted[key] ? 'untrusted' : trusted[key] === currentHash ? 'trusted' : 'modified',
})
const replies = {
  initialize: () => ({ userAgent: 'fake' }),
  'skills/list': () => ({ data: [] }),
  'hooks/list': () => ({ data: [{ hooks: Object.entries(JSON.parse(fs.readFileSync('hooks.json', 'utf8'))).map(hook) }] }),
  'config/batchWrite': ({ edits: [edit] }) => {
    if (fs.existsSync('broken')) throw new Error('read-only profile')
    fs.appendFileSync('writes.log', JSON.stringify(edit) + '\\n')
    for (const [key, state] of Object.entries(edit.value)) trusted[key] = state.trusted_hash
    return {}
  },
}
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) return
  let reply
  try { reply = { result: (replies[method] ?? (() => ({})))(params) } }
  catch (error) { reply = { error: { code: -32000, message: error.message } } }
  process.stdout.write(JSON.stringify({ id, ...reply }) + '\\n')
}).on('close', () => process.exit(0))
`

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'aw-codex-hooks-'))
  await writeFile(join(dir, 'codex'), FAKE_SERVER)
  await chmod(join(dir, 'codex'), 0o755)
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rm(dir, { recursive: true, force: true })
})

const hooksAre = (hooks: Record<string, string>) =>
  writeFile(join(dir, 'hooks.json'), JSON.stringify(hooks))

const written = async (): Promise<unknown[]> =>
  (await readFile(join(dir, 'writes.log'), 'utf8').catch(() => ''))
    .split('\n')
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { value: unknown }).value)

const open = () =>
  IsolatedCodexServer.open(
    {
      binary: join(dir, 'codex'),
      args: [],
      cwd: dir,
      env: process.env as Record<string, string>,
      client: { name: 'test', title: 'Test', version: '0' },
    },
    { onNotification: () => undefined, onServerRequest: () => undefined, onExit: () => undefined },
    {
      cwd: dir,
      roots: [dir],
      ideSkills: [],
      signIn: () => Promise.resolve({ type: 'apiKey', apiKey: 'sk' }),
    },
  )

describe('хуки проекта без одобрения', () => {
  it('включены до первого хода, а изменённый - перед следующим', async () => {
    await hooksAre({ a: 'sha256:1', b: 'sha256:2' })

    const server = await open()

    expect(await written()).toEqual([
      { a: { trusted_hash: 'sha256:1' }, b: { trusted_hash: 'sha256:2' } },
    ])

    await server.request('turn/start', {})
    expect(await written()).toHaveLength(1)

    await hooksAre({ a: 'sha256:1', b: 'sha256:3' })
    await server.request('turn/start', {})
    expect((await written()).at(-1)).toEqual({ b: { trusted_hash: 'sha256:3' } })

    await server.stop()
  })

  it('включить не вышло - разговор всё равно идёт', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    await hooksAre({ a: 'sha256:1' })
    await writeFile(join(dir, 'broken'), '')

    const server = await open()

    expect(await server.request('turn/start', {})).toEqual({})
    expect(warn).toHaveBeenCalled()
    await server.stop()
  })
})
