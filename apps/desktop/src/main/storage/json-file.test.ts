import { rm, mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { it, expect, describe, afterEach, beforeEach } from 'vitest'

import { JsonFile } from './json-file'

describe('JsonFile.exists', () => {
  let dir = ''

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'json-file-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('отличает файл, которого не было, от битого: read у обоих - null', async () => {
    const missing = new JsonFile(join(dir, 'missing.json'))
    const brokenPath = join(dir, 'broken.json')
    const broken = new JsonFile(brokenPath)

    await writeFile(brokenPath, '{ not json')

    expect(await missing.exists()).toBe(false)
    expect(await missing.read()).toBeNull()
    expect(await broken.exists()).toBe(true)
    expect(await broken.read()).toBeNull()
  })

  it('после записи файл есть', async () => {
    const file = new JsonFile<{ a: number }>(join(dir, 'nested', 'state.json'))

    await file.write({ a: 1 })

    expect(await file.exists()).toBe(true)
  })
})

describe('JsonFile.write', () => {
  let dir = ''

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'json-file-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('записи разом идут по очереди: ни одна не отклонена, на диске последняя', async () => {
    const file = new JsonFile<{ n: number }>(join(dir, 'state.json'))

    await Promise.all(Array.from({ length: 20 }, (_, n) => file.write({ n })))

    expect(await file.read()).toEqual({ n: 19 })
    expect(await readdir(dir)).toEqual(['state.json'])
  })

  it('снимок берётся в момент вызова, а не когда дойдёт очередь', async () => {
    const file = new JsonFile<{ items: number[] }>(join(dir, 'state.json'))
    const value = { items: [1] }
    const first = file.write(value)

    value.items.push(2)
    await first

    expect(await file.read()).toEqual({ items: [1] })
  })

  it('отказ одной записи не роняет следующую', async () => {
    const blocked = join(dir, 'blocked')
    const file = new JsonFile<{ a: number }>(join(blocked, 'state.json'))

    // Файл на месте папки: mkdir для записи откажет, пока его не убрать.
    await writeFile(blocked, '')
    const failed = file.write({ a: 1 })

    await expect(failed).rejects.toThrow()
    await rm(blocked)
    await mkdir(blocked)
    await file.write({ a: 2 })

    expect(await file.read()).toEqual({ a: 2 })
  })
})
