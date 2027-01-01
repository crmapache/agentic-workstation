import { execFileSync } from 'node:child_process'
import { rm, stat, chmod, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { gitAction, provideGitProjectEnv } from '../git/git-runner'
import { JsonFile } from '../storage/json-file'
import { CleanBook } from './clean-book'
import type { StoredCleanBook } from './clean-book'
import { HarnessDesk } from './harness-desk'
import { harnessDiff, readHarnessFile } from './harness-file'
import { HarnessRefusal } from './harness-refusal'
import type { StoredProjectHarness } from './project-harness'
import { harnessEnv, ProjectHarness } from './project-harness'
import { worktreeOrigin } from './project-origin'
import { providerHarness } from './provider-harness'

/** «Только проектный харнес» (ADR 0319): настройка проектов, HARNESS.md и отказы. */

let dir = ''
let app = ''

const storePath = () => join(dir, 'data', 'projects.json')
const load = () => ProjectHarness.load(new JsonFile<StoredProjectHarness>(storePath()))

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'aw-harness-')))
  app = join(dir, 'app')
  await mkdir(app)
  await writeFile(join(app, 'HARNESS.md'), 'one\ntwo\n')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
    cwd: app,
    stdio: 'ignore',
  })

const modeOf = async (path: string) => (await stat(path)).mode & 0o777

describe('настройка проекта', () => {
  it('выключена, пока человек не включил, и переживает перезапуск IDE', async () => {
    const harness = await load()

    expect(harness.policyOf(app)).toBeNull()

    await harness.set(app, true)

    expect((await load()).policyOf(app)).toEqual({ root: app, approvedHash: '', codexHooks: {} })
    expect((await load()).policyOf(join(dir, 'other'))).toBeNull()

    await harness.set(app, false)

    expect((await load()).policyOf(app)).toBeNull()
  })

  it('worktree и его подпапка живут по настройке исходного проекта', async () => {
    const copy = join(dir, 'copy')

    await mkdir(join(app, 'packages', 'web'), { recursive: true })
    git('init', '-q')
    git('add', '-A')
    git('commit', '-qm', 'init')
    git('worktree', 'add', copy)
    await mkdir(join(copy, 'packages', 'web'), { recursive: true })

    const harness = await load()

    await harness.set(app, true)
    await harness.set(join(app, 'packages', 'web'), false)

    expect(worktreeOrigin(copy)).toBe(app)
    expect(worktreeOrigin(app)).toBeNull()
    expect(harness.policyOf(copy)?.root).toBe(app)
    expect(harness.policyOf(join(copy, 'packages', 'web'))).toBeNull()

    // Переключатель в worktree - тот же самый.
    await harness.set(copy, false)
    expect(harness.policyOf(app)).toBeNull()
  })

  it('битый файл настройки - отказ каждому запуску, а не полный уровень', async () => {
    await (await load()).set(app, true)
    await writeFile(storePath(), '{"projects": {"/x": {"isOn": "ye')

    const broken = await load()

    expect(broken.isReadable).toBe(false)
    expect(broken.isIsolated(app)).toBe(true)
    expect(() => broken.policyOf(app)).toThrow(HarnessRefusal)
    expect(() => broken.policyOf('/any')).toThrow(/could not read/)
    // Команде человека битая настройка не мешает: файл для неё просто не подтверждён.
    expect(harnessEnv(broken, app)).toEqual({ AW_HARNESS_APPROVED_SHA256: '' })

    await broken.set(app, true)
    expect(broken.policyOf('/any')).toBeNull()
  })

  it('не записалась - не считается включённой', async () => {
    const harness = await load()

    await writeFile(join(dir, 'data'), 'не папка')

    await expect(harness.set(app, true)).rejects.toThrow()
    expect(harness.policyOf(app)).toBeNull()
  })

  it('о перемене узнают панели', async () => {
    const harness = await load()
    const changed = vi.fn()

    harness.onChange(changed)
    await harness.set(app, true)

    expect(changed).toHaveBeenCalledExactlyOnceWith(app)
  })
})

describe('кому можно работать', () => {
  it('провайдер без такого режима и чужой аккаунт - отказ, обычный проект - всем', async () => {
    const harness = await load()
    const admit = (provider: 'claude' | 'codex' | 'kimi' | 'antigravity' | 'opencode') =>
      providerHarness(provider, () => harness).admit

    admit('kimi')(app, '')
    admit('claude')(app, 'shared:key')
    await harness.set(app, true)

    expect(() => admit('claude')(app, '')).not.toThrow()
    expect(() => admit('codex')(app, '')).not.toThrow()

    for (const provider of ['kimi', 'antigravity', 'opencode'] as const) {
      expect(() => admit(provider)(app, '')).toThrow(/does not work in a project/)
    }
    expect(() => admit('claude')(app, 'shared:key')).toThrow(/shared account/)
  })
})

describe('HARNESS.md', () => {
  const desk = async () => {
    const harness = await load()

    return { harness, desk: new HarnessDesk({ harness, codexHooks: () => Promise.resolve([]) }) }
  }

  it('подтверждается ровно та версия, что на экране, и видна разница с ней', async () => {
    const { harness, desk: view } = await desk()

    await harness.set(app, true)

    const shown = (await view.view(app)).file

    expect(shown).toMatchObject({ status: 'new', approvedAt: null, diff: [] })

    await chmod(join(app, 'HARNESS.md'), 0o644)
    await writeFile(join(app, 'HARNESS.md'), 'one\nthree\n')
    await view.approveFile(app, shown.hash ?? '')
    expect((await view.view(app)).file.status).toBe('new')

    await view.approveFile(app, (await view.view(app)).file.hash ?? '')
    expect((await view.view(app)).file.status).toBe('approved')
    expect(harnessEnv(harness, app)).toEqual({
      AW_HARNESS_APPROVED_SHA256: (await readHarnessFile(app))?.hash,
    })

    await writeFile(join(app, 'HARNESS.md'), 'one\nfour\n')
    expect((await view.view(app)).file).toMatchObject({
      status: 'changed',
      diff: [
        { kind: 'same', line: 1, text: 'one' },
        { kind: 'del', text: 'three' },
        { kind: 'add', line: 2, text: 'four' },
      ],
    })
  })

  it('помечен «только чтение», а редактор IDE его пишет и возвращает пометку', async () => {
    const { harness, desk: view } = await desk()
    const file = join(app, 'HARNESS.md')

    await harness.set(app, true)
    expect(await modeOf(file)).toBe(0o444)
    expect(view.isEditable(app, 'HARNESS.md')).toBe(true)
    expect(view.isEditable(app, 'README.md')).toBe(false)

    await view.writing(app, 'HARNESS.md', () => writeFile(file, 'edited'))
    expect(await readFile(file, 'utf8')).toBe('edited')
    expect(await modeOf(file)).toBe(0o444)

    await expect(
      view.writing(app, 'HARNESS.md', () => Promise.reject(new Error('disk is full'))),
    ).rejects.toThrow('disk is full')
    expect(await modeOf(file)).toBe(0o444)

    await harness.set(app, false)
    expect(await modeOf(file)).toBe(0o644)
  })

  it('обычному проекту отпечаток не достаётся, файла нет - так и видно', async () => {
    const { harness, desk: view } = await desk()

    await rm(join(app, 'HARNESS.md'))

    expect(harnessEnv(harness, app)).toEqual({})
    expect((await view.view(app)).file).toMatchObject({ status: 'missing', hash: null })
  })

  it('отпечаток видят и хуки git проекта, а у обычного переменной нет', async () => {
    const { harness } = await desk()
    const seen = join(dir, 'seen')
    const commit = (name: string) => gitAction(app, ['commit', '--allow-empty', '-m', name])

    git('init', '-q')
    git('config', 'user.email', 't@example.com')
    git('config', 'user.name', 't')
    await mkdir(join(app, '.git', 'hooks'), { recursive: true })
    await writeFile(
      join(app, '.git', 'hooks', 'pre-commit'),
      `#!/bin/sh\nprintf '%s;' "\${AW_HARNESS_APPROVED_SHA256-none}" >> '${seen}'\n`,
      { mode: 0o755 },
    )
    provideGitProjectEnv((cwd) => harnessEnv(harness, cwd))
    expect((await commit('ordinary')).ok).toBe(true)

    await harness.set(app, true)

    const hash = (await readHarnessFile(app))?.hash ?? ''

    await harness.approve(app, hash)
    expect((await commit('isolated')).ok).toBe(true)
    provideGitProjectEnv(() => ({}))

    expect(await readFile(seen, 'utf8')).toBe(`none;${hash};`)
  })

  it('разница далёких правок - с пропуском между ними', () => {
    const before = Array.from({ length: 30 }, (_, at) => `line ${at}`)
    const after = before.with(2, 'first').with(25, 'second')
    const rows = harnessDiff(before.join('\n'), after.join('\n'))

    expect(rows.filter((row) => row.kind === 'gap')).toHaveLength(1)
    expect(rows.filter((row) => row.kind === 'add').map((row) => [row.line, row.text])).toEqual([
      [3, 'first'],
      [26, 'second'],
    ])
  })
})

describe('хуки Codex', () => {
  it('одобряются только показанные и только в показанном виде', async () => {
    const harness = await load()
    const hook = { event: 'preToolUse', matcher: '', command: 'check' }
    const desk = new HarnessDesk({
      harness,
      codexHooks: (policy) =>
        Promise.resolve(
          ['a', 'b'].map((key) => ({
            ...hook,
            key,
            hash: `sha256:${key}`,
            state: policy.codexHooks[key] === `sha256:${key}` ? 'approved' : 'new',
          })),
        ),
    })

    await harness.set(app, true)
    await desk.approveHooks(app, ['sha256:a', 'sha256:foreign'])

    expect(harness.policyOf(app)?.codexHooks).toEqual({ a: 'sha256:a' })
    expect((await desk.scanned(app))?.approvedHooks).toEqual(new Set(['a']))
    expect((await desk.view(app)).codexHooks?.map((one) => one.state)).toEqual(['approved', 'new'])
  })
})

describe('книга чистых журналов', () => {
  it('журнал, в который дописали мимо IDE, снова считается нечистым', async () => {
    const journal = join(dir, 'chat.jsonl')
    const file = new JsonFile<StoredCleanBook>(join(dir, 'book.json'))
    const book = await CleanBook.load(file)

    await writeFile(journal, 'a\n')
    expect(await book.isClean(journal)).toBe(false)

    await book.note(journal)
    expect(await (await CleanBook.load(file)).isClean(journal)).toBe(true)

    await writeFile(journal, 'a\nb\n')
    expect(await book.isClean(journal)).toBe(false)
  })
})
