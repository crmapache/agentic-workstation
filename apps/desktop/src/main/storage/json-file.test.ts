import { rm, mkdtemp, writeFile } from 'node:fs/promises'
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
