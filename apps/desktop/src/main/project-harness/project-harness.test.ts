import { execFileSync } from 'node:child_process'
import { rm, stat, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { JsonFile } from '../storage/json-file'
import { CleanBook } from './clean-book'
import type { StoredCleanBook } from './clean-book'
import { HarnessDesk } from './harness-desk'
import { HarnessRefusal } from './harness-refusal'
import type { StoredProjectHarness } from './project-harness'
import { ProjectHarness } from './project-harness'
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

    expect((await load()).policyOf(app)).toEqual({ root: app })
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

    await broken.set(app, true)
    expect(broken.policyOf('/any')).toBeNull()
  })

  it('не записалась - не считается включённой', async () => {
    const harness = await load()

    await writeFile(join(dir, 'data'), 'не папка')

    await expect(harness.set(app, true)).rejects.toThrow()
    expect(harness.policyOf(app)).toBeNull()
  })

  // До 0.1.127 в записи лежали подтверждённый HARNESS.md и одобренные хуки Codex (ADR 0321).
  it('запись с подтверждениями читается, а сами они из неё уходят', async () => {
    await mkdir(join(dir, 'data'))
    await writeFile(
      storePath(),
      JSON.stringify({
        projects: {
          [app]: {
            isOn: true,
            approved: { hash: 'h', at: 1, text: 'one' },
            codexHooks: { a: 'b' },
          },
        },
      }),
    )

    const harness = await load()

    expect(harness.policyOf(app)).toEqual({ root: app })

    await harness.set(app, true)

    expect(JSON.parse(await readFile(storePath(), 'utf8'))).toEqual({
      projects: { [app]: { isOn: true } },
    })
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

  it('виден, когда он есть в проекте', async () => {
    const { desk: view } = await desk()

    expect((await view.view(app)).hasFile).toBe(true)

    await rm(join(app, 'HARNESS.md'))

    expect((await view.view(app)).hasFile).toBe(false)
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
