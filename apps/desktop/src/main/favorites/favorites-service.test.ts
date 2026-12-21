import { rm, mkdir, rename, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { ProjectFavorites } from '@shared/favorites'

import { projectAt, serviceAt } from '../fs/file-ops-test-kit'
import { JsonFile } from '../storage/json-file'
import { FavoritesService } from './favorites-service'
import type { FavoritesState } from './favorites-state'

/** Избранное на настоящей временной папке: порядок, пропавшее с диска, переносы, перезапуск. */

let base = ''
let root = ''
let sent: ProjectFavorites[] = []

const project = () => projectAt(root)

const load = () =>
  FavoritesService.load(
    new JsonFile<FavoritesState>(join(base, 'favorites.json')),
    (_root, favorites) => void sent.push(favorites),
  )

const pathsOf = ({ entries }: ProjectFavorites) => entries.map(({ relativePath }) => relativePath)

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'favorites-'))
  root = join(base, 'repo')
  sent = []
  await project().put('src/ui/b.ts', 'b')
  await project().put('src/file10.ts', '10')
  await project().put('file2.ts', '2')
})

afterEach(() => rm(base, { recursive: true, force: true }))

describe('избранное', () => {
  it('папки сверху, файлы по имени; корень и путь за проектом не берутся; переживает запуск', async () => {
    const favorites = await load()
    const marked = await favorites.set(
      root,
      ['src/file10.ts', 'file2.ts', 'src/ui', '', '../out.ts'],
      true,
    )

    expect(marked.missing).toEqual([])
    expect(marked.entries).toEqual([
      { name: 'ui', relativePath: 'src/ui', kind: 'directory', isSymlink: false },
      { name: 'file2.ts', relativePath: 'file2.ts', kind: 'file', isSymlink: false },
      { name: 'file10.ts', relativePath: 'src/file10.ts', kind: 'file', isSymlink: false },
    ])
    expect(pathsOf(await (await load()).list(root))).toEqual(pathsOf(marked))
    expect(pathsOf(await favorites.set(root, ['src/ui', 'file2.ts'], false))).toEqual([
      'src/file10.ts',
    ])
    expect(await favorites.list(join(base, 'other'))).toEqual({ entries: [], missing: [] })
  })

  it('пропавшее с диска скрыто, но помнится: вернулось - снова в списке', async () => {
    const favorites = await load()

    await favorites.set(root, ['file2.ts'], true)
    await rename(join(root, 'file2.ts'), join(base, 'away.ts'))
    expect(await favorites.list(root)).toEqual({ entries: [], missing: ['file2.ts'] })

    await rename(join(base, 'away.ts'), join(root, 'file2.ts'))
    expect(pathsOf(await favorites.list(root))).toEqual(['file2.ts'])
  })

  it('перенос из дерева и его отмена ведут отметку за файлом', async () => {
    const favorites = await load()
    const { service } = serviceAt(join(base, 'bin'), {
      moved: (at, moves) => void favorites.moved(at, moves),
    })

    await favorites.set(root, ['src/ui/b.ts', 'file2.ts'], true)

    const outcome = await service.move(root, [{ from: 'src', to: 'lib' }], false)

    await expect
      .poll(async () => pathsOf(await favorites.list(root)))
      .toEqual(['lib/ui/b.ts', 'file2.ts'])
    await expect.poll(() => sent.map(pathsOf)).toEqual([['lib/ui/b.ts', 'file2.ts']])

    if (!outcome.ok || !outcome.undo) throw new Error('перенос не вышел')

    await service.revert(root, outcome.undo)
    await expect.poll(() => sent.map(pathsOf).slice(1)).toEqual([['src/ui/b.ts', 'file2.ts']])
  })

  it('папку перенесли вне IDE - отметка на новом месте; часть файлов ушла - на старом', async () => {
    const favorites = await load()

    await favorites.set(root, ['src', 'src/ui'], true)
    await mkdir(join(root, 'kit'))
    await rename(join(root, 'src/ui'), join(root, 'kit/ui'))
    await favorites.moved(root, [{ from: 'src/ui/b.ts', to: 'kit/ui/b.ts' }])

    expect(pathsOf(await favorites.list(root))).toEqual(['src', 'kit/ui'])
  })

  it('перенос не об отмеченном - окну ничего не шлётся', async () => {
    const favorites = await load()

    await favorites.set(root, ['file2.ts'], true)
    await favorites.moved(root, [{ from: 'src/ui/b.ts', to: 'src/ui/c.ts' }])

    expect(sent).toEqual([])
  })
})
