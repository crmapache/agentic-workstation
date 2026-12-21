import { execFileSync } from 'node:child_process'
import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, afterAll, describe, afterEach, beforeAll } from 'vitest'

import type { CommitPushResult } from '@shared/commit-push'

import type {
  GitDiffWire,
  GitChangesWire,
} from '@agentic-workstation/remote-protocol/git-wire-types'

import { gitSources } from '../desk-sources'
import { bridgeSetup, stopBridges } from '../__fixtures__/fake-bridge'
import { fakeDesk } from '../__fixtures__/fake-desk'
import { RECENT_PATH } from '../__fixtures__/fake-ide'
import { GitStatusService } from '../../git/git-status-service'
import type { WorkspaceService } from '../../workspace/workspace-service'
import type { CommitPushDesk } from '../../git/commit-push/commit-push'
import { sizeOf } from './fit'
import { fitDiff, diffLines, LINE_ON_PHONE } from './git-diff-wire'
import { projectKey } from './project-keys'
import { READ_BUDGET } from './reads-fit'

afterEach(stopBridges)

const IDENTITY = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
}

const dataOf = <T>(outcome: unknown): T => (outcome as { data: T }).data

let root = ''
let repo = ''

const gitIn = (...args: string[]) =>
  execFileSync('git', args, { cwd: repo, env: { ...process.env, ...IDENTITY } }).toString()

const write = async (path: string, content: string | Buffer) => {
  await mkdir(join(repo, path, '..'), { recursive: true })
  await writeFile(join(repo, path), content)
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'aw-phone-git-'))
  repo = join(root, 'repo')
  execFileSync('git', ['init', '--initial-branch=main', repo], { cwd: root })
  await write('src/app.ts', `${Array.from({ length: 20 }, (_, n) => `line ${n + 1}`).join('\n')}\n`)
  await write('src/gone.ts', 'bye\n')
  await write('logo.bin', Buffer.from([0x89, 0x50, 0x00, 0x01]))
  gitIn('add', '.')
  gitIn('commit', '-m', 'init')
  await write(
    'src/app.ts',
    `${Array.from({ length: 20 }, (_, n) => (n === 1 ? 'line two' : `line ${n + 1}`)).join('\n')}\nline 21\n`,
  )
  await rm(join(repo, 'src/gone.ts'))
  await write('notes.md', `see ${repo}/src\n`)
  await write('logo.bin', Buffer.from([0x89, 0x50, 0x00, 0x02]))
})

afterAll(() => rm(root, { recursive: true, force: true }))

/** Мост на настоящем репозитории: сервис статуса и чтение файлов - те же, что у окна. */
const gitSetup = (result?: CommitPushResult) => {
  const setup = bridgeSetup()
  const { workspace } = setup.ide
  const pushed: string[] = []
  const commitPush = {
    run: (rootPath: string) => {
      pushed.push(rootPath)

      return Promise.resolve(
        result ?? { outcome: 'failed', stage: 'nothing', details: 'There is nothing to commit.' },
      )
    },
  } as unknown as CommitPushDesk
  const status = new GitStatusService({
    status: () => undefined,
    changes: () => undefined,
    lines: () => undefined,
  })

  workspace.projects = [...workspace.projects, { id: 'repo', name: 'repo', rootPath: repo }]
  setup.bridge.workspaceChanged()
  setup.ide.ports.desk = fakeDesk({
    git: gitSources(
      { getState: () => workspace } as unknown as WorkspaceService,
      status,
      commitPush,
    ),
  })

  return { ...setup, pushed, key: projectKey(repo) }
}

describe('изменения проекта с телефона (ADR 0261)', () => {
  it('список: ветка, файлы по видам, счёт строк, без папок машины', async () => {
    const { command, key } = gitSetup()
    const changes = dataOf<GitChangesWire>(await command('git.changes', { projectKey: key }))

    expect(changes).toMatchObject({ state: 'listed', place: { branch: 'main' }, cut: false })
    expect(changes.files.map((file) => [file.path, file.kind])).toEqual(
      expect.arrayContaining([
        ['src/app.ts', 'modified'],
        ['src/gone.ts', 'deleted'],
        ['notes.md', 'untracked'],
        ['logo.bin', 'modified'],
      ]),
    )
    expect(changes.added).toBeGreaterThanOrEqual(2)
    expect(JSON.stringify(changes)).not.toContain(root)
  })

  it('разница: правка с контекстом и пропуском, новый и удалённый файл, двоичный - словом', async () => {
    const { command, key } = gitSetup()
    const diffOf = async (path: string) =>
      dataOf<GitDiffWire>(await command('git.diff', { projectKey: key, path }))
    const app = await diffOf('src/app.ts')

    expect(app.state).toBe('text')
    expect(app.lines.filter((line) => line.kind !== 'ctx')).toEqual([
      { kind: 'del', old: 2, new: null, text: 'line 2' },
      { kind: 'add', old: null, new: 2, text: 'line two' },
      { kind: 'gap', old: null, new: null, text: '' },
      { kind: 'add', old: null, new: 21, text: 'line 21' },
    ])
    expect((await diffOf('src/gone.ts')).lines).toEqual([
      { kind: 'del', old: 1, new: null, text: 'bye' },
    ])
    // Новый файл с путём машины внутри: путь на телефон не едет - метка проекта.
    expect((await diffOf('notes.md')).lines).toEqual([
      { kind: 'add', old: null, new: 1, text: 'see {project}/src' },
    ])
    expect(await diffOf('logo.bin')).toMatchObject({ state: 'binary', lines: [] })
    // Файла нет в изменениях - не открывается, даже если он есть на диске.
    expect(await diffOf('src/../../etc/hosts')).toMatchObject({ state: 'gone', lines: [] })
  })

  it('Commit and push - кнопкой окна, итог формой провода; закрытый проект - отказ', async () => {
    const result: CommitPushResult = {
      outcome: 'committed',
      message: 'Rename the app line',
      by: 'claude',
      details: `rejected: ${repo} is behind`,
    }
    const { command, key, pushed } = gitSetup(result)

    expect(await command('git.commitPush', { projectKey: key })).toMatchObject({
      ok: true,
      data: {
        outcome: 'committed',
        stage: '',
        message: 'Rename the app line',
        details: 'rejected: {project} is behind',
      },
    })
    expect(pushed).toEqual([repo])
    expect(await command('git.changes', { projectKey: projectKey(RECENT_PATH) })).toMatchObject({
      ok: false,
      code: 'notOpen',
    })
  })
})

describe('разница в кадр', () => {
  it('длинная строка - началом, не влезло - начало и cut', () => {
    const long = diffLines('', `${'x'.repeat(LINE_ON_PHONE * 3)}\n`) ?? []
    const many =
      diffLines('', Array.from({ length: 20_000 }, (_, n) => `row ${n}`).join('\n')) ?? []
    const fitted = fitDiff({ path: 'a', state: 'text', lines: many, cut: false }, 50_000)

    expect(
      fitDiff({ path: 'a', state: 'text', lines: long, cut: false }, READ_BUDGET),
    ).toMatchObject({ cut: true, lines: [{ text: 'x'.repeat(LINE_ON_PHONE) }] })
    expect(fitted.cut).toBe(true)
    expect(fitted.lines[0]).toEqual({ kind: 'add', old: null, new: 1, text: 'row 0' })
    expect(sizeOf(fitted)).toBeLessThanOrEqual(50_000)
  })
})
