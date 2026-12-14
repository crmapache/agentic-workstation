import { rm, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { projectAt, serviceAt } from './file-ops-test-kit'
import { insideRoot } from './file-paste'

/**
 * Вставка в дерево из системного буфера (ADR 0189): файлы Finder и Проводника, свои файлы,
 * вырезанное и картинка без файла - на настоящих папках, буфер - в памяти.
 */

let root = ''
let outside = ''
let bin = ''

const project = () => projectAt(root)

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'paste-root-'))
  outside = await mkdtemp(join(tmpdir(), 'paste-outside-'))
  bin = await mkdtemp(join(tmpdir(), 'paste-bin-'))
})

afterEach(async () => {
  for (const dir of [root, outside, bin]) await rm(dir, { recursive: true, force: true })
})

describe('вставка из системного буфера', () => {
  it('файлы и папки снаружи - копией в папку, занятое имя - «copy», как в Finder', async () => {
    const { service, clipboard } = serviceAt(bin)

    await writeFile(join(outside, 'shot.png'), 'png')
    await mkdir(join(outside, 'kit'))
    await writeFile(join(outside, 'kit', 'a.txt'), 'a')
    await project().put('UI fixes/1/shot.png', 'old')
    await clipboard.write([join(outside, 'shot.png'), join(outside, 'kit')], 'copy')

    expect(await service.paste(root, 'UI fixes/1')).toMatchObject({
      ok: true,
      effect: { added: ['UI fixes/1/shot copy.png', 'UI fixes/1/kit'], moved: [], removed: [] },
      failed: 0,
    })
    expect(await project().read('UI fixes/1/kit/a.txt')).toBe('a')
    expect(await readFile(join(outside, 'shot.png'), 'utf8')).toBe('png')
  })

  it('картинка без файла - image.png, вторая - «image copy.png»; пустой буфер - отказ', async () => {
    const { service, clipboard } = serviceAt(bin)

    await mkdir(join(root, 'shots'))
    clipboard.image(Buffer.from('png-bytes'))

    expect(await service.paste(root, 'shots')).toMatchObject({
      effect: { added: ['shots/image.png'] },
    })
    expect(await service.paste(root, 'shots')).toMatchObject({
      effect: { added: ['shots/image copy.png'] },
    })
    expect(await project().read('shots/image.png')).toBe('png-bytes')

    clipboard.board = { files: [], image: false, cut: false }

    expect(await service.paste(root, 'shots')).toEqual({ ok: false, code: 'empty' })
  })

  it('вырезанное снаружи - переносом, буфер после него пуст; папка в саму себя - отказ', async () => {
    const { service, clipboard } = serviceAt(bin)

    await writeFile(join(outside, 'note.md'), 'n')
    await project().put('src/a.ts', '')
    await clipboard.write([join(outside, 'note.md')], 'cut')

    expect(await service.paste(root, 'src')).toMatchObject({ effect: { added: ['src/note.md'] } })
    expect(await project().has('src/note.md')).toBe(true)
    expect(clipboard.board.files).toEqual([])

    await clipboard.write([join(root, 'src')], 'copy')

    expect(await service.paste(root, 'src')).toEqual({ ok: false, code: 'intoItself' })
  })

  it('своё вырезанное - перенос внутри проекта; уже лежащее там - не действие', async () => {
    const { service, clipboard } = serviceAt(bin)

    await project().put('src/a.ts', 'a')
    await mkdir(join(root, 'lib'))
    await clipboard.write([join(root, 'src/a.ts')], 'cut')

    expect(await service.clipboard(root)).toEqual({ files: ['src/a.ts'], image: false, cut: true })
    expect(await service.paste(root, 'lib')).toMatchObject({
      effect: { moved: [{ from: 'src/a.ts', to: 'lib/a.ts' }] },
    })

    await clipboard.write([join(root, 'lib/a.ts')], 'cut')

    expect(await service.paste(root, 'lib')).toMatchObject({
      ok: true,
      effect: { moved: [], added: [], removed: [] },
      undo: null,
    })
  })

  it('в буфер - только пути проекта; чужие файлы в буфере - путём null', async () => {
    const { service, clipboard } = serviceAt(bin)

    await project().put('a.ts', '')

    expect(await service.copyToClipboard(root, ['a.ts'], 'copy')).toEqual({
      ok: true,
      path: 'a.ts',
    })
    expect(clipboard.board).toEqual({ files: [join(root, 'a.ts')], image: false, cut: false })
    expect(await service.copyToClipboard(root, ['../x'], 'copy')).toEqual({
      ok: false,
      code: 'invalidName',
    })

    await clipboard.write([join(outside, 'x.txt'), join(root, 'a.ts')], 'copy')

    expect(await service.clipboard(root)).toEqual({
      files: [null, 'a.ts'],
      image: false,
      cut: false,
    })
  })

  it('брошенное мышью - копией: пути с диска и файлы без пути байтами; негодное имя - отказ', async () => {
    const { service } = serviceAt(bin)

    await writeFile(join(outside, 'note.md'), 'n')
    await mkdir(join(outside, 'kit'))
    await writeFile(join(outside, 'kit', 'k.txt'), 'k')
    await mkdir(join(root, 'in'))
    await project().put('in/photo.png', 'old')

    expect(
      await service.importFiles(root, 'in', [
        { kind: 'path', path: join(outside, 'note.md') },
        { kind: 'path', path: join(outside, 'kit') },
        { kind: 'bytes', name: 'photo.png', bytes: new Uint8Array([1, 2, 3]) },
        { kind: 'bytes', name: '../evil.png', bytes: new Uint8Array([1]) },
        { kind: 'path', path: 'relative/x.txt' },
      ]),
    ).toMatchObject({
      ok: true,
      effect: { added: ['in/note.md', 'in/kit', 'in/photo copy.png'] },
      failed: 2,
      code: 'invalidName',
    })
    expect(await project().read('in/kit/k.txt')).toBe('k')
    expect(await readFile(join(outside, 'note.md'), 'utf8')).toBe('n')
  })
})

describe('путь от корня для вставки', () => {
  it('внутри - путь окна, сам корень и снаружи - null, корень-ссылка сверяется и с целью', async () => {
    expect(await insideRoot(root, root)).toBeNull()
    expect(await insideRoot(root, join(root, 'a', 'b.txt'))).toBe('a/b.txt')
    expect(await insideRoot(root, join(await realpath(root), 'c.txt'))).toBe('c.txt')
    expect(await insideRoot(root, join(outside, 'd.txt'))).toBeNull()
  })
})
