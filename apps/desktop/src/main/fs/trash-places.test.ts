import { rm, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { createTrashPlaces } from './trash-places'

/**
 * Возврат из корзины (ADR 0189) на временных папках: «нет в корзине» - только когда места
 * правда нет, занятое прежнее место - отказ, а не перезапись.
 */

let dir = ''

const places = () =>
  createTrashPlaces(() => Promise.reject(new Error('системную корзину не трогаем')))

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'trash-places-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('возврат из корзины', () => {
  it('переносит на прежнее место, создавая папки по дороге', async () => {
    await writeFile(join(dir, 'trashed.txt'), 'x')

    expect(await places().restore(join(dir, 'trashed.txt'), join(dir, 'a', 'b.txt'))).toBeNull()
    expect(await readFile(join(dir, 'a', 'b.txt'), 'utf8')).toBe('x')
  })

  it('места в корзине нет - «нет в корзине»; прежнее место занято - «занято»', async () => {
    await mkdir(join(dir, 'bin'))
    await writeFile(join(dir, 'bin', 'x.txt'), 'old')
    await writeFile(join(dir, 'x.txt'), 'new')

    expect(await places().restore(join(dir, 'bin', 'gone.txt'), join(dir, 'gone.txt'))).toBe(
      'notInTrash',
    )
    expect(await places().restore(join(dir, 'bin', 'x.txt'), join(dir, 'x.txt'))).toBe('exists')
    expect(await readFile(join(dir, 'x.txt'), 'utf8')).toBe('new')
  })
})
