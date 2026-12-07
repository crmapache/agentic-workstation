import { rm, mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import { eraseCodexThread } from './thread-erase'

const env = vi.hoisted(() => ({ home: '' }))

vi.mock('../../process/shell-env', () => ({
  loginShellEnv: () => Promise.resolve({ CODEX_HOME: env.home }),
}))

const PARENT = '01a1efed-3ca9-7a73-9533-2b0c4d19b306'
const CHILD = '01a1eff5-b216-75f3-b4e8-e9581b3641f0'
const OTHER = '01a1efe9-43e1-7ff3-8832-c99ceb5a1d28'

let root = ''

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'aw-codex-erase-'))
  env.home = root
  await mkdir(join(root, 'shell_snapshots'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Каталог, у которого PARENT - родитель CHILD; deleted - кого и в каком порядке удалили. */
const catalogOf = (refuse: readonly string[] = []) => {
  const deleted: string[] = []

  return {
    deleted,
    children: (threadId: string) => Promise.resolve(threadId === PARENT ? [CHILD] : []),
    deleteThread: (threadId: string) => {
      deleted.push(threadId)

      return Promise.resolve(!refuse.includes(threadId))
    },
  }
}

describe('удаление разговора Codex', () => {
  it('подагенты первыми, потом сам поток; строки истории и снимки оболочки - прочь', async () => {
    for (const id of [PARENT, CHILD, OTHER]) {
      await writeFile(join(root, 'shell_snapshots', `${id}.17.sh`), 'echo')
    }

    await writeFile(
      join(root, 'history.jsonl'),
      [PARENT, OTHER].map((id) => JSON.stringify({ session_id: id, text: id })).join('\n'),
    )

    const catalog = catalogOf()

    expect(await eraseCodexThread(catalog, '/p', PARENT)).toBe(true)
    expect(catalog.deleted).toEqual([CHILD, PARENT])
    expect(await readdir(join(root, 'shell_snapshots'))).toEqual([`${OTHER}.17.sh`])
    expect(await readFile(join(root, 'history.jsonl'), 'utf8')).toBe(
      JSON.stringify({ session_id: OTHER, text: OTHER }),
    )
  })

  it('Codex не удалил поток - не всё стёрто, остатки всё равно убраны', async () => {
    await writeFile(join(root, 'shell_snapshots', `${PARENT}.1.sh`), 'echo')

    expect(await eraseCodexThread(catalogOf([PARENT]), '/p', PARENT)).toBe(false)
    expect(await readdir(join(root, 'shell_snapshots'))).toEqual([])
  })

  it('id не похож на поток - ничего не трогается', async () => {
    const catalog = catalogOf()

    expect(await eraseCodexThread(catalog, '/p', '../x')).toBe(false)
    expect(catalog.deleted).toEqual([])
  })
})
