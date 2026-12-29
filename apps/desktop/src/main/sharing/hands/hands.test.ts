import {
  rm,
  mkdir,
  mkdtemp,
  readdir,
  symlink,
  readFile,
  realpath,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { PermissionMode } from '@shared/conversation'

import { SeenFiles, editForAgent, readForAgent, writeForAgent } from './hands-files'
import { HandsGate } from './hands-gate'
import { HandsShell } from './hands-shell'

let root = ''
let project = ''

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'aw-hands-')))
  project = join(root, 'project')
  await mkdir(project)
  await writeFile(join(root, 'secret.txt'), 'secret')
  await writeFile(join(project, 'a.txt'), 'one\ntwo\ntwo\n')
})

afterEach(() => rm(root, { recursive: true, force: true }))

const gate = (mode: PermissionMode = 'default', readable: string[] = []) =>
  new HandsGate({ projectPath: project, mode: () => mode, readable })

describe('ворота рук', () => {
  it('команда - только с «да» человека на неё, один раз', async () => {
    const doors = gate()
    const input = { command: 'ls', description: 'List' }

    await expect(doors.toRun(input)).rejects.toThrow('not allowed')
    doors.approve('Bash', { description: 'List', command: 'ls' })
    await expect(doors.toRun({ command: 'ls; rm -rf /', description: 'List' })).rejects.toThrow()
    await doors.toRun(input)
    await expect(doors.toRun(input)).rejects.toThrow('not allowed')
  })

  it.each<[PermissionMode, boolean, boolean]>([
    ['default', false, false],
    ['plan', false, false],
    ['readOnly', false, false],
    ['acceptEdits', true, false],
    ['auto', true, false],
    ['bypassPermissions', true, true],
  ])('режим %s: правки %s, команды %s', async (mode, edits, commands) => {
    const doors = gate(mode)
    const changed = doors.toChange('Write', join(project, 'a.txt'), {})

    await (edits
      ? expect(changed).resolves.toBe(join(project, 'a.txt'))
      : expect(changed).rejects.toThrow('not allowed'))

    const ran = doors.toRun({ command: 'ls' })

    await (commands
      ? expect(ran).resolves.toBeUndefined()
      : expect(ran).rejects.toThrow('not allowed'))
  })

  it('спрашивает сам, с настоящим вызовом: «нет» - отказ, «да» действует один раз', async () => {
    const asked: unknown[] = []
    const answers = [true, false]
    const doors = new HandsGate({
      projectPath: project,
      mode: () => 'default',
      readable: [],
      ask: (tool, input) => {
        asked.push([tool, input])

        return Promise.resolve(answers.shift() ?? false)
      },
    })

    await doors.toRun({ command: 'ls' })
    await expect(doors.toRun({ command: 'ls' })).rejects.toThrow('refused')
    expect(asked).toEqual([
      ['Bash', { command: 'ls' }],
      ['Bash', { command: 'ls' }],
    ])
  })

  it.each(['.git/config', '.claude/settings.json', 'sub/.GIT/hooks/pre-commit', '.mcp.json'])(
    'правку %s режим «принимать правки» не пускает: её содержимое кто-то выполнит',
    async (file) => {
      await expect(gate('acceptEdits').toChange('Write', join(project, file), {})).rejects.toThrow(
        'not allowed',
      )
      await expect(
        gate('bypassPermissions').toChange('Write', join(project, file), {}),
      ).resolves.toContain(project)
    },
  )

  it('ссылка в никуда - отказ: запись по ней ушла бы за проект', async () => {
    await symlink(join(root, 'not-yet.txt'), join(project, 'dangling'))

    const doors = gate('bypassPermissions')

    await expect(doors.toChange('Write', join(project, 'dangling'), {})).rejects.toThrow('nowhere')
    await expect(doors.toRead(join(project, 'dangling'))).rejects.toThrow('nowhere')
  })

  it('за папку проекта не выпускает ни путём, ни ссылкой, и в режиме без вопросов тоже', async () => {
    await symlink(root, join(project, 'link'))

    const doors = gate('bypassPermissions')

    for (const path of [
      join(root, 'secret.txt'),
      '../secret.txt',
      join(project, 'link', 'secret.txt'),
      `${project}-other/x`,
    ]) {
      await expect(doors.toRead(path)).rejects.toThrow('outside the project')
      await expect(doors.toChange('Write', path, {})).rejects.toThrow('outside the project')
    }

    await expect(doors.toChange('Write', join(project, 'link', 'new.txt'), {})).rejects.toThrow()
    await expect(doors.toRead('a.txt')).resolves.toBe(join(project, 'a.txt'))
  })

  it('файл харнеса вне проекта читать можно, менять - нет', async () => {
    const doors = gate('bypassPermissions', [join(root, 'secret.txt')])

    await expect(doors.toRead(join(root, 'secret.txt'))).resolves.toBeTruthy()
    await expect(doors.toChange('Edit', join(root, 'secret.txt'), {})).rejects.toThrow()
  })
})

describe('файлы рук', () => {
  it('читает с номерами строк и куском', async () => {
    const seen = new SeenFiles()
    const path = join(project, 'a.txt')

    expect((await readForAgent(path, {}, seen)).content[0]).toMatchObject({
      text: '1\tone\n2\ttwo\n3\ttwo\n4\t',
    })
    expect((await readForAgent(path, { offset: 2, limit: 1 }, seen)).content[0]).toMatchObject({
      text: '2\ttwo',
    })
    await expect(readForAgent(join(project, 'no'), {}, seen)).rejects.toThrow('does not exist')
    await expect(readForAgent(project, {}, seen)).rejects.toThrow('folder')
  })

  it('не меняет файл вслепую и после чужой правки', async () => {
    const seen = new SeenFiles()
    const path = join(project, 'a.txt')
    const edit = { from: 'one', to: '$&!', all: false }

    await expect(editForAgent(path, edit, seen)).rejects.toThrow('Read this file first')
    await expect(writeForAgent(path, 'x', seen)).rejects.toThrow('Read this file first')
    await readForAgent(path, {}, seen)
    await editForAgent(path, edit, seen)
    expect(await readFile(path, 'utf8')).toBe('$&!\ntwo\ntwo\n')

    await new Promise((resolve) => setTimeout(resolve, 15))
    await writeFile(path, 'human was here')
    await expect(writeForAgent(path, 'x', seen)).rejects.toThrow('has changed')
  })

  it('неоднозначная замена - отказ, с replace_all - все', async () => {
    const seen = new SeenFiles()
    const path = join(project, 'a.txt')

    await readForAgent(path, {}, seen)
    await expect(editForAgent(path, { from: 'two', to: '2', all: false }, seen)).rejects.toThrow(
      'found 2 times',
    )
    await expect(editForAgent(path, { from: 'zzz', to: '2', all: true }, seen)).rejects.toThrow(
      'not found',
    )
    await editForAgent(path, { from: 'two', to: '2', all: true }, seen)
    expect(await readFile(path, 'utf8')).toBe('one\n2\n2\n')
  })

  it('две правки разом обе остаются, а чтение мимо файла не разрешает его затереть', async () => {
    const seen = new SeenFiles()
    const path = join(project, 'a.txt')

    await expect(readForAgent(path, { offset: 99 }, seen)).rejects.toThrow('only 4 lines')
    await expect(writeForAgent(path, 'x', seen)).rejects.toThrow('Read this file first')
    await readForAgent(path, {}, seen)
    await Promise.all([
      editForAgent(path, { from: 'one', to: '1', all: false }, seen),
      editForAgent(path, { from: 'two\ntwo', to: '2', all: false }, seen),
    ])
    expect(await readFile(path, 'utf8')).toBe('1\n2\n')
  })

  it('новый файл создаётся вместе с папками', async () => {
    const path = join(project, 'deep/er/new.txt')

    await writeForAgent(path, 'hi', new SeenFiles())
    expect(await readFile(path, 'utf8')).toBe('hi')
  })
})

describe('команды рук', () => {
  const shellWith = () => {
    let ready: (env: Record<string, string>) => void = () => undefined
    const env = new Promise<Record<string, string>>((resolve) => (ready = resolve))

    return {
      shell: new HandsShell(project, () => env, join(root, 'output')),
      ready: () => ready({ PATH: '/usr/bin:/bin' }),
    }
  }

  it('ход остановили, пока команда готовилась, - она не стартует', async () => {
    const { shell, ready } = shellWith()
    const stop = new AbortController()
    const ran = shell.run('touch late.txt', undefined, stop.signal)

    stop.abort()
    ready()

    await expect(ran).rejects.toThrow('stopped')
    await shell.dispose()
    expect(await readdir(project)).toEqual(['a.txt'])
  })

  it('разговор кончился - и фоновая команда не стартует, и её вывода на диске нет', async () => {
    const { shell, ready } = shellWith()
    const started = shell.start('touch late.txt', new AbortController().signal)
    const failed = expect(started).rejects.toThrow('stopped')

    await shell.dispose()
    ready()
    await failed
    expect(await readdir(project)).toEqual(['a.txt'])
  })
})
