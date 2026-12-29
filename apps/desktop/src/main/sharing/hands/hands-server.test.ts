import { rm, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { PermissionMode } from '@shared/conversation'

import { EMPTY_HARNESS } from '../harness/guest-harness'
import type { Environment } from '../../process/shell-env'
import { Hands } from './hands-server'

let root = ''
let project = ''
let hands: Hands[] = []

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'aw-hands-server-')))
  project = join(root, 'project')
  await mkdir(join(project, 'src'), { recursive: true })
  await writeFile(join(project, 'src/a.ts'), 'let a = 1\n')
  await writeFile(join(root, 'ts-rule.md'), 'Never use any.')
})

afterEach(async () => {
  await Promise.all(hands.map((one) => one.dispose()))
  hands = []
  await rm(root, { recursive: true, force: true })
})

const make = (mode: PermissionMode = 'bypassPermissions') => {
  const one = new Hands({
    projectPath: project,
    mode: () => mode,
    harness: {
      ...EMPTY_HARNESS,
      scoped: [{ globs: ['src/**/*.ts'], path: join(root, 'ts-rule.md') }],
    },
    env: () => Promise.resolve(process.env as Environment),
    outputDir: join(root, 'output'),
  })
  const call = async (
    name: string,
    args: Record<string, unknown>,
    signal = new AbortController().signal,
  ) => {
    const result = await one.server.call(name, args, signal)

    return {
      text: result.content.map((part) => (part.type === 'text' ? part.text : part.type)).join('\n'),
      isError: result.isError === true,
    }
  }

  hands.push(one)

  return { one, call }
}

describe('сервер рук', () => {
  it('команда идёт в папке проекта, код выхода и вывод - модели', async () => {
    const { call } = make()

    expect(await call('Bash', { command: 'pwd' })).toEqual({ text: project, isError: false })
    expect(await call('Bash', { command: 'echo bad >&2; exit 3' })).toEqual({
      text: 'bad\nExit code 3',
      isError: true,
    })
    expect((await call('Bash', { command: 'sleep 5', timeout: 80 })).text).toContain('out of time')
  })

  it('без согласия человека команда не идёт, а с ним - одна', async () => {
    const { one, call } = make('default')
    const input = { command: 'touch made' }

    expect(await call('Bash', input)).toMatchObject({ isError: true })
    await expect(readFile(join(project, 'made'))).rejects.toThrow()
    one.gate.approve('Bash', input)
    expect((await call('Bash', input)).isError).toBe(false)
    expect((await call('Bash', input)).isError).toBe(true)
  })

  it('остановленный ход гасит команду', async () => {
    const { call } = make()
    const stop = new AbortController()
    const running = call('Bash', { command: 'sleep 20; touch late' }, stop.signal)

    setTimeout(() => stop.abort(), 60)
    expect((await running).isError).toBe(true)
  })

  it('фоновая команда: вывод читается файлом вне проекта, гасится по id', async () => {
    const { call } = make('bypassPermissions')
    const started = await call('Bash', { command: 'echo up; sleep 20', run_in_background: true })
    const [, id = '', file = ''] = /id (\w+)\. Its output goes to (\S+)\.$/.exec(started.text) ?? []

    await expect.poll(async () => (await call('Read', { file_path: file })).text).toContain('up')
    expect((await call('KillBash', { id })).text).toBe('Stopped.')
    await expect
      .poll(async () => (await call('KillBash', { id })).text)
      .toBe('It has already ended.')
  })

  it('правило под файлы приходит с первым подходящим файлом и один раз', async () => {
    const { call } = make()

    expect((await call('Read', { file_path: 'src/a.ts' })).text).toContain('Never use any.')
    expect((await call('Read', { file_path: 'src/a.ts' })).text).not.toContain('Never use any.')
  })

  it('незнакомый инструмент и поле не того вида - понятный отказ', async () => {
    const { call } = make()

    expect(await call('Nope', { file_path: 'x' })).toMatchObject({ isError: true })
    expect(await call('Read', { file_path: 7 })).toEqual({
      text: 'file_path must be a string.',
      isError: true,
    })
  })
})
