import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import type { FileOpsOutcome } from '@shared/file-ops'

import { projectAt, serviceAt } from './file-ops-test-kit'

/**
 * Отмена и повтор действий дерева журналом главного процесса (ADR 0189): у каждого действия -
 * ключ, его отмена отвечает ключом повтора. На настоящих папках, корзина - своя временная.
 */

let root = ''
let outside = ''
let bin = ''

const project = () => projectAt(root)

/** Ключ отмены вышедшего действия; не вышло - тест падает здесь, а не дальше. */
const undoOf = (outcome: FileOpsOutcome): string => {
  if (!outcome.ok || !outcome.undo) throw new Error(`нет ключа отмены: ${JSON.stringify(outcome)}`)

  return outcome.undo
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'revert-root-'))
  outside = await mkdtemp(join(tmpdir(), 'revert-outside-'))
  bin = await mkdtemp(join(tmpdir(), 'revert-bin-'))
})

afterEach(async () => {
  for (const dir of [root, outside, bin]) await rm(dir, { recursive: true, force: true })
})

describe('отмена и повтор действий дерева', () => {
  it('корзина: отмена возвращает на место, повтор убирает снова', async () => {
    const { service } = serviceAt(bin)

    await project().put('src/a.ts', 'a')
    await project().put('src/b.ts', 'b')

    const undo = undoOf(await service.trash(root, ['src/a.ts', 'src/b.ts']))
    const undone = await service.revert(root, undo)

    expect(undone).toMatchObject({ ok: true, effect: { added: ['src/b.ts', 'src/a.ts'] } })
    expect(await project().read('src/a.ts')).toBe('a')

    expect(await service.revert(root, undoOf(undone))).toMatchObject({
      effect: { removed: ['src/a.ts', 'src/b.ts'] },
    })
    expect(await project().has('src/a.ts')).toBe(false)
  })

  it('перенос со ссылками: отмена кладёт назад и переписывает ссылки обратно', async () => {
    const { service } = serviceAt(bin)

    await project().put('src/Foo.ts', 'export const foo = 1')
    await project().put('src/a.ts', "import { foo } from './Foo'")

    const undo = undoOf(await service.move(root, [{ from: 'src/Foo.ts', to: 'lib/Foo.ts' }], true))

    expect(await project().read('src/a.ts')).toBe("import { foo } from '../lib/Foo'")
    expect(await service.revert(root, undo)).toMatchObject({
      effect: { moved: [{ from: 'lib/Foo.ts', to: 'src/Foo.ts' }] },
      references: { count: 1 },
    })
    expect(await project().read('src/a.ts')).toBe("import { foo } from './Foo'")
  })

  it('созданное, дубликат и вставленное - отмена убирает в корзину, повтор возвращает', async () => {
    const { service, clipboard } = serviceAt(bin)

    await project().put('a.ts', 'a')

    const created = undoOf(await service.create(root, '', 'docs', 'directory'))
    const duplicated = undoOf(await service.duplicate(root, ['a.ts']))

    clipboard.image(Buffer.from('png'))

    const pasted = undoOf(await service.paste(root, ''))

    expect(await service.revert(root, pasted)).toMatchObject({ effect: { removed: ['image.png'] } })

    const redo = undoOf(await service.revert(root, duplicated))

    expect(await project().has('a copy.ts')).toBe(false)
    expect(await service.revert(root, redo)).toMatchObject({ effect: { added: ['a copy.ts'] } })
    expect(await project().read('a copy.ts')).toBe('a')
    expect(await service.revert(root, created)).toMatchObject({ effect: { removed: ['docs'] } })
  })

  it('принесённое снаружи вырезанным - отмена уносит туда, откуда взяли', async () => {
    const { service, clipboard } = serviceAt(bin)

    await mkdir(join(root, 'in'))
    await writeFile(join(outside, 'note.md'), 'n')
    await clipboard.write([join(outside, 'note.md')], 'cut')

    const undo = undoOf(await service.paste(root, 'in'))
    const redo = undoOf(await service.revert(root, undo))

    expect(await project().has('in/note.md')).toBe(false)
    expect(await service.revert(root, redo)).toMatchObject({ effect: { added: ['in/note.md'] } })
    expect(await project().read('in/note.md')).toBe('n')
  })

  it('ключ - один раз и только своему проекту; занятое место - отказ, а не перезапись', async () => {
    const { service } = serviceAt(bin)

    await project().put('a.ts', 'old')

    const undo = undoOf(await service.trash(root, ['a.ts']))

    expect(await service.revert(outside, undo)).toEqual({ ok: false, code: 'expired' })

    await project().put('a.ts', 'new')

    expect(await service.revert(root, undo)).toEqual({ ok: false, code: 'exists' })
    expect(await project().read('a.ts')).toBe('new')
    expect(await service.revert(root, undo)).toEqual({ ok: false, code: 'expired' })
  })
})
